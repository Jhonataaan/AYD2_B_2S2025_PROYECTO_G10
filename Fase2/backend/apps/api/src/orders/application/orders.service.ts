import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { randomBytes, randomUUID } from 'crypto';
import { OutboxService } from '@sgo/outbox';
import type {
  AuthUserContext,
  CreateOrderDto,
  Money,
  OperationContext,
  OrderChannel,
  OrderDto,
  OrderItemDto,
  OrderQueryDto,
  OrderStatus,
  OrderStatusDto,
  OrderStatusHistoryDto,
  OrderSummaryDto,
  OrderTimelineItem,
  PaginatedOrdersResultDto,
  SupportOrderSearchQueryDto,
  OrderStatusNotificationPayload,
  InvoiceGenerationJobPayload,
} from '@sgo/contracts';
import {
  INVOICE_GENERATION_JOB_TYPE,
  ORDER_STATUS_NOTIFICATION_JOB_TYPE,
} from '@sgo/contracts';
import {
  CART_USE_CASES,
  type CartUseCases,
} from '../../cart/application/ports/cart-use-cases.port.js';
import { assertValidOrderTransition } from '../domain/order-state-machine.js';
import type { OrderUseCases } from './ports/order-use-cases.port.js';

interface OrderRow {
  id: string;
  order_number: string;
  customer_id: string;
  channel: OrderChannel;
  reservation_id: string | null;
  total_amount: string;
  total_currency: string;
  status: OrderStatus;
  idempotency_key: string | null;
  created_at: Date;
  updated_at: Date;
}

interface OrderItemRow {
  id: string;
  order_id: string;
  sku_id: string;
  sku: string;
  product_name: string;
  quantity: number;
  unit_price_amount: string;
  unit_price_currency: string;
  subtotal_amount: string;
  subtotal_currency: string;
  attributes: Record<string, string> | null;
  created_at: Date;
}

interface OrderHistoryRow {
  id: string;
  order_id: string;
  previous_status: OrderStatus | null;
  new_status: OrderStatus;
  actor_id: string;
  actor_role: string;
  reason: string | null;
  correlation_id: string;
  created_at: Date;
}

interface OrderSummaryRow extends OrderRow {
  items_count: string;
  shipment_status?: string | null;
}

@Injectable()
export class OrdersService implements OrderUseCases {
  constructor(
    private readonly dataSource: DataSource,
    @Inject(CART_USE_CASES) private readonly cartService: CartUseCases,
    private readonly outboxService: OutboxService,
  ) {}

  async createOrder(
    customerId: string,
    channel: OrderChannel,
    dto: CreateOrderDto,
    context: OperationContext,
  ): Promise<OrderDto> {
    const idempotencyKey = context.idempotencyKey?.trim() || null;

    // 1. Verificar si la orden ya existe
    if (idempotencyKey) {
      const existing = await this.findOrderByIdempotencyKey(idempotencyKey);
      if (existing) {
        return existing;
      }
    }

    // 2. Obtener carrito y snapshot
    const cartChannel = channel === 'CALL_CENTER' ? 'CALL_CENTER' : 'WEB';
    const cart = await this.cartService.getOrCreateCart(
      customerId,
      cartChannel,
    );
    if (!cart.items || cart.items.length === 0) {
      throw new BadRequestException({
        title: 'Carrito vacío',
        detail:
          'No se puede generar una orden a partir de un carrito sin productos.',
        code: 'EMPTY_CART_ORDER_ATTEMPT',
      });
    }

    const snapshot = cart.snapshot;
    const orderNumber = this.generateOrderNumber();
    const correlationId = context.correlationId || randomUUID();
    const actorId = context.actorId || customerId;
    const actorRole = channel === 'CALL_CENTER' ? 'CALL_CENTER' : 'CUSTOMER';

    const orderId = randomUUID();
    const totalAmount = (snapshot.total.amountMinor / 100).toFixed(2);
    const totalCurrency = snapshot.total.currency || 'GTQ';

    // 3. Persistir transaccionalmente
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      // Inserción de orden
      await queryRunner.query(
        `INSERT INTO "orders"."orders" (
          "id", "order_number", "customer_id", "channel", "reservation_id",
          "total_amount", "total_currency", "status", "idempotency_key",
          "created_at", "updated_at"
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now(), now())`,
        [
          orderId,
          orderNumber,
          customerId,
          channel,
          dto.reservationId || null,
          totalAmount,
          totalCurrency,
          'PENDING_PAYMENT',
          idempotencyKey,
        ],
      );

      // Inserción de ítems de la orden como un snapshot
      for (const item of snapshot.items) {
        const itemId = randomUUID();
        const unitPriceAmount = (
          item.product.unitPrice.amountMinor / 100
        ).toFixed(2);
        const subtotalAmount = (item.subtotal.amountMinor / 100).toFixed(2);
        const attributesJson = item.product.attributes
          ? JSON.stringify(item.product.attributes)
          : null;

        await queryRunner.query(
          `INSERT INTO "orders"."order_items" (
            "id", "order_id", "sku_id", "sku", "product_name", "quantity",
            "unit_price_amount", "unit_price_currency", "subtotal_amount", "subtotal_currency",
            "attributes", "created_at"
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, now())`,
          [
            itemId,
            orderId,
            item.product.skuId,
            item.product.sku,
            item.product.name,
            item.quantity,
            unitPriceAmount,
            item.product.unitPrice.currency || totalCurrency,
            subtotalAmount,
            item.subtotal.currency || totalCurrency,
            attributesJson,
          ],
        );
      }

      // Registro inicial del historial de estados de la orden
      await queryRunner.query(
        `INSERT INTO "orders"."order_status_history" (
          "id", "order_id", "previous_status", "new_status", "actor_id", "actor_role",
          "reason", "correlation_id", "created_at"
        ) VALUES (gen_random_uuid(), $1, NULL, $2, $3, $4, $5, $6, now())`,
        [
          orderId,
          'PENDING_PAYMENT',
          actorId,
          actorRole,
          'Creación de orden desde carrito omnicanal',
          correlationId,
        ],
      );

      await queryRunner.commitTransaction();
    } catch (err: any) {
      await queryRunner.rollbackTransaction();
      // Si hubo una inserción concurrente que colisionó con la clave de idempotencia
      if (err?.code === '23505' && idempotencyKey) {
        const existing = await this.findOrderByIdempotencyKey(idempotencyKey);
        if (existing) {
          return existing;
        }
      }
      throw err;
    } finally {
      await queryRunner.release();
    }

    // 4. Limpiar carrito después de la creación de la orden
    try {
      await this.cartService.clearCart(customerId, cartChannel);
    } catch {
      // Se ignora: la orden ya está colocada de forma segura
    }

    const createdOrder = await this.getOrderByIdInternal(orderId);
    if (!createdOrder) {
      throw new NotFoundException('Orden no encontrada tras la creación');
    }
    return createdOrder;
  }

  async getCustomerOrders(
    customerId: string,
    query: OrderQueryDto,
  ): Promise<PaginatedOrdersResultDto> {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(query.limit) || 10));
    const offset = (page - 1) * limit;

    const whereConditions = ['"customer_id" = $1'];
    const params: any[] = [customerId];

    if (query.status) {
      params.push(query.status);
      whereConditions.push(`"status" = $${params.length}`);
    }

    const whereSql = whereConditions.join(' AND ');

    // Total count
    const countResult = await this.dataSource.query(
      `SELECT COUNT(*)::int AS total FROM "orders"."orders" WHERE ${whereSql}`,
      params,
    );
    const total = countResult[0]?.total ?? 0;

    // Lista paginada con el recuento de ítems
    params.push(limit, offset);
    const rows: OrderSummaryRow[] = await this.dataSource.query(
      `SELECT o.*,
        (SELECT COALESCE(SUM(oi.quantity), 0)::int
         FROM "orders"."order_items" oi
         WHERE oi.order_id = o.id) AS items_count,
        (SELECT s.status
         FROM "logistics"."shipments" s
         WHERE s.order_id = o.id
         LIMIT 1) AS shipment_status
       FROM "orders"."orders" o
       WHERE ${whereSql}
       ORDER BY o.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );

    return {
      items: rows.map((r) => this.mapSummaryRow(r)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  async getOrderById(
    orderId: string,
    user: AuthUserContext,
  ): Promise<OrderDto> {
    const order = await this.getOrderByIdInternal(orderId);
    if (!order) {
      throw new NotFoundException(
        `Orden con identificador "${orderId}" no encontrada.`,
      );
    }

    // Verifica la propiedad a menos que el usuario tenga un rol de soporte o admin elevado
    const isStaff =
      user.roles.includes('CALL_CENTER') || user.roles.includes('ADMIN');
    if (!isStaff && order.customerId !== user.id) {
      throw new ForbiddenException(
        'No tiene permisos para consultar esta orden.',
      );
    }

    return order;
  }

  async getOrderStatus(
    orderId: string,
    user: AuthUserContext,
  ): Promise<OrderStatusDto> {
    // Consulta rápida, ligera y local indexada (< 5s SLA)
    const orderRows: {
      id: string;
      order_number: string;
      customer_id: string;
      status: OrderStatus;
      updated_at: Date;
    }[] = await this.dataSource.query(
      `SELECT "id", "order_number", "customer_id", "status", "updated_at"
         FROM "orders"."orders"
         WHERE "id"::text = $1 OR "order_number" = $1
         LIMIT 1`,
      [orderId],
    );

    if (!orderRows || orderRows.length === 0) {
      throw new NotFoundException(`Orden "${orderId}" no encontrada.`);
    }

    const orderRow = orderRows[0];
    const isStaff =
      user.roles.includes('CALL_CENTER') || user.roles.includes('ADMIN');
    if (!isStaff && orderRow.customer_id !== user.id) {
      throw new ForbiddenException(
        'No tiene permisos para consultar esta orden.',
      );
    }

    const historyRows: {
      new_status: OrderStatus;
      created_at: Date;
      reason: string | null;
    }[] = await this.dataSource.query(
      `SELECT "new_status", "created_at", "reason"
         FROM "orders"."order_status_history"
         WHERE "order_id" = $1
         ORDER BY "created_at" ASC`,
      [orderRow.id],
    );

    const timeline: OrderTimelineItem[] = historyRows.map((h) => ({
      status: h.new_status,
      timestamp: h.created_at.toISOString(),
      reason: h.reason || undefined,
    }));

    return {
      orderId: orderRow.id,
      orderNumber: orderRow.order_number,
      status: orderRow.status,
      updatedAt: orderRow.updated_at.toISOString(),
      timeline,
    };
  }

  async searchSupportOrders(
    query: SupportOrderSearchQueryDto,
    _context: OperationContext,
  ): Promise<PaginatedOrdersResultDto> {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(query.limit) || 10));
    const offset = (page - 1) * limit;

    const whereParts: string[] = ['1=1'];
    const params: any[] = [];

    if (query.status) {
      params.push(query.status);
      whereParts.push(`o.status = $${params.length}`);
    }

    if (query.query && query.query.trim().length > 0) {
      const q = `%${query.query.trim()}%`;
      params.push(q);
      const paramIdx = params.length;
      whereParts.push(`(
        o.order_number ILIKE $${paramIdx}
        OR u.email ILIKE $${paramIdx}
        OR c.first_name ILIKE $${paramIdx}
        OR c.last_name ILIKE $${paramIdx}
        OR o.customer_id::text ILIKE $${paramIdx}
      )`);
    }

    const whereSql = whereParts.join(' AND ');

    const countSql = `
      SELECT COUNT(*)::int AS total
      FROM "orders"."orders" o
      LEFT JOIN "identity"."users" u ON u.id = o.customer_id
      LEFT JOIN "identity"."customers" c ON c.id = o.customer_id
      WHERE ${whereSql}
    `;
    const countResult = await this.dataSource.query(countSql, params);
    const total = countResult[0]?.total ?? 0;

    params.push(limit, offset);
    const dataSql = `
      SELECT o.*,
        (SELECT COALESCE(SUM(oi.quantity), 0)::int
         FROM "orders"."order_items" oi
         WHERE oi.order_id = o.id) AS items_count,
        (SELECT s.status
         FROM "logistics"."shipments" s
         WHERE s.order_id = o.id
         LIMIT 1) AS shipment_status
      FROM "orders"."orders" o
      LEFT JOIN "identity"."users" u ON u.id = o.customer_id
      LEFT JOIN "identity"."customers" c ON c.id = o.customer_id
      WHERE ${whereSql}
      ORDER BY o.created_at DESC
      LIMIT $${params.length - 1} OFFSET $${params.length}
    `;

    const rows: OrderSummaryRow[] = await this.dataSource.query(
      dataSql,
      params,
    );

    return {
      items: rows.map((r) => this.mapSummaryRow(r)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    };
  }

  async getSupportOrderById(
    orderId: string,
    context: OperationContext,
    agentUser: AuthUserContext,
  ): Promise<OrderDto> {
    const order = await this.getOrderByIdInternal(orderId);
    if (!order) {
      throw new NotFoundException(
        `Orden con identificador "${orderId}" no encontrada.`,
      );
    }

    // Insertar registro de auditoría en support.audit_logs
    try {
      await this.dataSource.query(
        `INSERT INTO "support"."audit_logs" (
          "actor_user_id", "subject_customer_id", "channel", "action", "correlation_id", "metadata"
        ) VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          agentUser.id,
          order.customerId,
          'CALL_CENTER',
          'SUPPORT_ORDER_VIEW',
          context.correlationId || randomUUID(),
          JSON.stringify({
            orderId: order.id,
            orderNumber: order.orderNumber,
            status: order.status,
            viewedAt: new Date().toISOString(),
          }),
        ],
      );
    } catch {
      // No falla la vista si la tabla de registro de auditoría está ausente o falla
    }

    return order;
  }

  /** Registra la transición y publica su notificación dentro de la misma transacción. */
  async transitionOrderStatus(
    orderId: string,
    newStatus: OrderStatus,
    context: OperationContext,
    reason?: string,
    transactionManager?: EntityManager,
  ): Promise<OrderDto> {
    const order = await this.getOrderByIdInternal(orderId, transactionManager);
    if (!order) {
      throw new NotFoundException(`Orden "${orderId}" no encontrada.`);
    }

    assertValidOrderTransition(order.status, newStatus);

    const actorId = context.actorId || 'SYSTEM';
    const correlationId = context.correlationId || randomUUID();

    const queryRunner = transactionManager
      ? undefined
      : this.dataSource.createQueryRunner();
    const statusHistoryId = randomUUID();
    if (queryRunner) {
      await queryRunner.connect();
      await queryRunner.startTransaction();
    }
    const manager = transactionManager ?? queryRunner!.manager;

    try {
      const updatedOrders: Array<{ id: string }> = await manager.query(
        `UPDATE "orders"."orders"
         SET "status" = $1, "updated_at" = now()
         WHERE "id" = $2 AND "status" = $3
         RETURNING "id"`,
        [newStatus, order.id, order.status],
      );
      if (updatedOrders.length === 0) {
        throw new ConflictException(
          'La orden cambió mientras se procesaba la transición; vuelve a consultar su estado.',
        );
      }

      await manager.query(
        `INSERT INTO "orders"."order_status_history" (
          "id", "order_id", "previous_status", "new_status", "actor_id", "actor_role",
          "reason", "correlation_id", "created_at"
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now())`,
        [
          statusHistoryId,
          order.id,
          order.status,
          newStatus,
          actorId,
          'SYSTEM',
          reason || `Transición automática a ${newStatus}`,
          correlationId,
        ],
      );

      const notificationPayload: OrderStatusNotificationPayload = {
        statusHistoryId,
        orderId: order.id,
        userId: order.customerId,
        orderNumber: order.orderNumber,
        previousStatus: order.status,
        newStatus,
      };
      await this.outboxService.enqueue(manager, {
        jobType: ORDER_STATUS_NOTIFICATION_JOB_TYPE,
        aggregateType: 'ORDER',
        aggregateId: order.id,
        payloadVersion: 1,
        payload: notificationPayload,
        deduplicationKey: `order-status-history:${statusHistoryId}`,
        correlationId,
      });

      // Si la orden pasa a pagada, creamos la factura PENDING y encolamos la certificación fiscal Outbox
      if (newStatus === 'PAID') {
        const invoiceId = randomUUID();
        const idempotencyKey = `inv-${order.orderNumber}-${Date.now()}`;
        const defaultTaxId = 'CF';
        const defaultCustomerName = 'CONSUMIDOR FINAL';

        const userRows: Array<{ full_name: string; email: string }> = await manager.query(
          `SELECT "full_name", "email" FROM "identity"."users" WHERE "id" = $1 LIMIT 1`,
          [order.customerId],
        );
        const customerName = userRows[0]?.full_name || defaultCustomerName;

        const totalDecimal = (order.total.amountMinor / 100).toFixed(2);

        const insertedInvoices: Array<{ id: string }> = await manager.query(
          `INSERT INTO "billing"."invoices" (
            "id", "order_id", "customer_id", "tax_id", "customer_name",
            "idempotency_key", "status", "total_amount", "currency"
          ) VALUES ($1, $2, $3, $4, $5, $6, 'PENDING', $7, $8)
          ON CONFLICT ("order_id") DO UPDATE
            SET "updated_at" = now()
          RETURNING "id"`,
          [
            invoiceId,
            order.id,
            order.customerId,
            defaultTaxId,
            customerName,
            idempotencyKey,
            totalDecimal,
            order.total.currency || 'GTQ',
          ],
        );

        const effectiveInvoiceId = insertedInvoices[0]?.id || invoiceId;

        const invoicePayload: InvoiceGenerationJobPayload = {
          invoiceId: effectiveInvoiceId,
          orderId: order.id,
          customerId: order.customerId,
          taxId: defaultTaxId,
          customerName,
          totalAmount: totalDecimal,
          currency: order.total.currency || 'GTQ',
          idempotencyKey,
        };

        await this.outboxService.enqueue(manager, {
          jobType: INVOICE_GENERATION_JOB_TYPE,
          aggregateType: 'INVOICE',
          aggregateId: effectiveInvoiceId,
          payloadVersion: 1,
          payload: invoicePayload as unknown as Record<string, unknown>,
          deduplicationKey: `invoice-gen:${effectiveInvoiceId}`,
          correlationId,
        });
      }

      if (queryRunner) await queryRunner.commitTransaction();
    } catch (err) {
      if (queryRunner) await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      if (queryRunner) await queryRunner.release();
    }

    const updated = await this.getOrderByIdInternal(order.id, transactionManager);
    return updated!;
  }

  // --- Private Helpers ---

  private async findOrderByIdempotencyKey(
    key: string,
  ): Promise<OrderDto | null> {
    const rows: OrderRow[] = await this.dataSource.query(
      `SELECT * FROM "orders"."orders" WHERE "idempotency_key" = $1 LIMIT 1`,
      [key],
    );
    if (!rows || rows.length === 0) {
      return null;
    }
    return this.getOrderByIdInternal(rows[0].id);
  }

  private async getOrderByIdInternal(
    idOrNumber: string,
    manager?: EntityManager,
  ): Promise<OrderDto | null> {
    const query = manager
      ? manager.query.bind(manager)
      : this.dataSource.query.bind(this.dataSource);
    const orderRows: OrderRow[] = await query(
      `SELECT * FROM "orders"."orders" WHERE "id"::text = $1 OR "order_number" = $1 LIMIT 1`,
      [idOrNumber],
    );
    if (!orderRows || orderRows.length === 0) {
      return null;
    }

    const orderRow = orderRows[0];

    const itemRows: OrderItemRow[] = await query(
      `SELECT * FROM "orders"."order_items" WHERE "order_id" = $1 ORDER BY "created_at" ASC`,
      [orderRow.id],
    );

    const historyRows: OrderHistoryRow[] = await query(
      `SELECT * FROM "orders"."order_status_history" WHERE "order_id" = $1 ORDER BY "created_at" ASC`,
      [orderRow.id],
    );

    return this.mapOrderDto(orderRow, itemRows, historyRows);
  }

  private mapOrderDto(
    order: OrderRow,
    items: OrderItemRow[],
    history: OrderHistoryRow[],
  ): OrderDto {
    const totalMinor = Math.round(Number(order.total_amount) * 100);
    const totalMoney: Money = {
      amountMinor: totalMinor,
      currency: order.total_currency,
    };

    return {
      id: order.id,
      orderNumber: order.order_number,
      customerId: order.customer_id,
      channel: order.channel,
      reservationId: order.reservation_id || undefined,
      total: totalMoney,
      totalFormatted: this.formatMoney(totalMinor, order.total_currency),
      status: order.status,
      items: items.map((i) => this.mapOrderItemDto(i)),
      history: history.map((h) => this.mapHistoryDto(h)),
      createdAt: order.created_at.toISOString(),
      updatedAt: order.updated_at.toISOString(),
    };
  }

  private mapOrderItemDto(row: OrderItemRow): OrderItemDto {
    const unitMinor = Math.round(Number(row.unit_price_amount) * 100);
    const subtotalMinor = Math.round(Number(row.subtotal_amount) * 100);

    return {
      id: row.id,
      skuId: row.sku_id,
      sku: row.sku,
      productName: row.product_name,
      quantity: row.quantity,
      unitPrice: {
        amountMinor: unitMinor,
        currency: row.unit_price_currency,
      },
      unitPriceFormatted: this.formatMoney(unitMinor, row.unit_price_currency),
      subtotal: {
        amountMinor: subtotalMinor,
        currency: row.subtotal_currency,
      },
      subtotalFormatted: this.formatMoney(subtotalMinor, row.subtotal_currency),
      attributes: row.attributes || undefined,
    };
  }

  private mapHistoryDto(row: OrderHistoryRow): OrderStatusHistoryDto {
    return {
      id: row.id,
      orderId: row.order_id,
      previousStatus: row.previous_status,
      newStatus: row.new_status,
      actorId: row.actor_id,
      actorRole: row.actor_role,
      reason: row.reason || undefined,
      correlationId: row.correlation_id,
      createdAt: row.created_at.toISOString(),
    };
  }

  private mapSummaryRow(row: OrderSummaryRow): OrderSummaryDto {
    const totalMinor = Math.round(Number(row.total_amount) * 100);
    return {
      id: row.id,
      orderNumber: row.order_number,
      customerId: row.customer_id,
      channel: row.channel,
      total: {
        amountMinor: totalMinor,
        currency: row.total_currency,
      },
      totalFormatted: this.formatMoney(totalMinor, row.total_currency),
      status: row.status,
      itemsCount: Number(row.items_count) || 0,
      shipmentStatus: row.shipment_status || null,
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
    };
  }

  private formatMoney(amountMinor: number, currency: string): string {
    const value = (amountMinor / 100).toFixed(2);
    return `${currency} ${value}`;
  }

  private generateOrderNumber(): string {
    const now = new Date();
    const yyyy = now.getUTCFullYear();
    const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(now.getUTCDate()).padStart(2, '0');
    const randomSuffix = randomBytes(3).toString('hex').toUpperCase();
    return `ORD-${yyyy}${mm}${dd}-${randomSuffix}`;
  }
}
