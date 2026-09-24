import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { randomUUID } from 'crypto';
import {
  INVENTORY_RESERVATION_PORT,
  ORDER_PLACED_JOB_TYPE,
  PAYMENT_PORT,
  type AuthUserContext,
  type CheckoutResultDto,
  type CreateCheckoutDto,
  type DeliveryDetailsDto,
  type InventoryReservationPort,
  type OperationContext,
  type OrderDto,
  type OrderItemDto,
  type OrderPlacedJobPayload,
  type OrderStatusHistoryDto,
  type PaymentPort,
} from '@sgo/contracts';
import { OutboxService } from '@sgo/outbox';
import {
  CART_USE_CASES,
  type CartUseCases,
} from '../../cart/application/ports/cart-use-cases.port.js';
import type { CheckoutUseCases } from './ports/checkout-use-cases.port.js';


interface OrderRow {
  id: string;
  order_number: string;
  customer_id: string;
  channel: string;
  reservation_id: string | null;
  total_amount: string;
  total_currency: string;
  status: string;
  idempotency_key: string | null;
  created_at: Date;
  updated_at: Date;
}

interface DeliveryRow {
  id: string;
  order_id: string;
  method: 'HOME_DELIVERY' | 'STORE_PICKUP';
  recipient_name: string | null;
  phone: string | null;
  address_line: string | null;
  city: string | null;
  department: string | null;
  store_location_id: string | null;
  notes: string | null;
  created_at: Date;
}

@Injectable()
export class CheckoutService implements CheckoutUseCases {
  constructor(
    private readonly dataSource: DataSource,
    @Inject(CART_USE_CASES) private readonly cartService: CartUseCases,
    @Inject(INVENTORY_RESERVATION_PORT)
    private readonly reservationPort: InventoryReservationPort,
    @Inject(PAYMENT_PORT)
    private readonly paymentPort: PaymentPort,
    private readonly outboxService: OutboxService,
  ) {}

  async processCheckout(
    user: AuthUserContext,
    dto: CreateCheckoutDto,
    context: OperationContext,
  ): Promise<CheckoutResultDto> {
    const idempotencyKey = context.idempotencyKey?.trim();
    if (!idempotencyKey) {
      throw new BadRequestException(
        'La cabecera Idempotency-Key es obligatoria para procesar el checkout.',
      );
    }

    // 1. Verificación de idempotencia
    const existingResult = await this.findExistingCheckoutResult(idempotencyKey);
    if (existingResult) {
      return existingResult;
    }

    // 2. Obtener y validar el snapshot del carrito
    const channel = dto.channel || 'WEB';
    const customerId = user.customerId || user.id;
    const cart = await this.cartService.getOrCreateCart(customerId, channel);
    if (!cart.items || cart.items.length === 0) {
      throw new BadRequestException(
        'El carrito está vacío. No se puede iniciar el checkout.',
      );
    }

    const snapshot = cart.snapshot;
    if (!snapshot || snapshot.items.length === 0) {
      throw new BadRequestException(
        'No se pudo generar un snapshot válido del carrito.',
      );
    }

    // 3. Coordinar la reserva de inventario (fuera de la transacción de BD)
    let reservationId = dto.reservationId;
    if (!reservationId) {
      try {
        const reservation = await this.reservationPort.reserve(
          snapshot,
          900, // 15 minutos de TTL
          context,
        );
        reservationId = reservation.reservationId;
      } catch (err: any) {
        throw new ConflictException(
          err.message || 'No fue posible reservar el inventario para el carrito.',
        );
      }
    }

    // 4. Validar método de entrega
    if (!dto.delivery || !dto.delivery.method) {
      throw new BadRequestException(
        'Debe especificar un método de entrega válido (HOME_DELIVERY o STORE_PICKUP).',
      );
    }

    if (
      dto.delivery.method === 'STORE_PICKUP' &&
      !dto.delivery.storeLocationId
    ) {
      throw new BadRequestException(
        'Para recogida en tienda debe seleccionar una tienda física.',
      );
    }

    // 5. Iniciar transacción breve y atómica en PostgreSQL
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    const orderId = randomUUID();
    const deliveryId = randomUUID();
    let outboxMessageId: string;
    const orderNumber = this.generateOrderNumber();
    const totalAmount = (snapshot.total.amountMinor / 100).toFixed(2);
    const totalCurrency = snapshot.total.currency || 'GTQ';
    const correlationId = context.correlationId || randomUUID();

    try {
      // 5.1 Inserción en orders.orders
      await queryRunner.query(
        `INSERT INTO "orders"."orders" (
          "id", "order_number", "customer_id", "channel", "reservation_id",
          "total_amount", "total_currency", "status", "idempotency_key",
          "created_at", "updated_at"
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now(), now())`,
        [
          orderId,
          orderNumber,
          user.id,
          channel,
          reservationId,
          totalAmount,
          totalCurrency,
          'PENDING_PAYMENT',
          idempotencyKey,
        ],
      );

      // 5.2 Inserción de ítems de la orden (snapshot inmutable)
      for (const item of snapshot.items) {
        const itemId = randomUUID();
        const unitPriceAmount = (
          item.product.unitPrice.amountMinor / 100
        ).toFixed(2);
        const subtotalAmount = (item.subtotal.amountMinor / 100).toFixed(2);

        await queryRunner.query(
          `INSERT INTO "orders"."order_items" (
            "id", "order_id", "sku_id", "sku", "product_name",
            "quantity", "unit_price_amount", "unit_price_currency",
            "subtotal_amount", "subtotal_currency", "attributes", "created_at"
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
            JSON.stringify(item.product.attributes || {}),
          ],
        );
      }

      // 5.3 Inserción de detalles de entrega en orders.order_deliveries
      await queryRunner.query(
        `INSERT INTO "orders"."order_deliveries" (
          "id", "order_id", "method", "recipient_name", "phone",
          "address_line", "city", "department", "store_location_id", "notes", "created_at"
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, now())`,
        [
          deliveryId,
          orderId,
          dto.delivery.method,
          dto.delivery.recipientName || null,
          dto.delivery.phone || null,
          dto.delivery.addressLine || null,
          dto.delivery.city || null,
          dto.delivery.department || null,
          dto.delivery.storeLocationId || null,
          dto.delivery.notes || null,
        ],
      );

      // 5.4 Inserción de historial inicial de estado
      await queryRunner.query(
        `INSERT INTO "orders"."order_status_history" (
          "id", "order_id", "previous_status", "new_status", "actor_id", "actor_role",
          "reason", "correlation_id", "created_at"
        ) VALUES ($1, $2, NULL, 'PENDING_PAYMENT', $3, 'CUSTOMER', $4, $5, now())`,
        [
          randomUUID(),
          orderId,
          user.id,
          'Orden creada exitosamente mediante checkout orquestado',
          correlationId,
        ],
      );

      // 5.5 Encolar el evento en el Outbox vigente dentro de la transacción.
      const outboxPayload: OrderPlacedJobPayload = {
        orderId,
        orderNumber,
        total: snapshot.total,
        occurredAt: new Date().toISOString(),
      };
      outboxMessageId = await this.outboxService.enqueue(queryRunner.manager, {
        jobType: ORDER_PLACED_JOB_TYPE,
        aggregateType: 'ORDER',
        aggregateId: orderId,
        payloadVersion: 1,
        payload: outboxPayload,
        deduplicationKey: `order-placed:${orderId}`,
        correlationId,
      });
      // TODO: Registrar el consumidor de orden creada cuando exista la integración que procese este evento.

      await queryRunner.commitTransaction();
    } catch (err: any) {
      await queryRunner.rollbackTransaction();

      // Colisión concurrente por Idempotency-Key
      if (err?.code === '23505' && idempotencyKey) {
        const existing = await this.findExistingCheckoutResult(idempotencyKey);
        if (existing) {
          return existing;
        }
      }

      throw err;
    } finally {
      await queryRunner.release();
    }

    // 6. Acciones post-commit (fuera de la transacción de BD)
    if (reservationId) {
      await this.reservationPort
        .consume(reservationId, context)
        .catch(() => {
          // TODO: Reintentar desde un handler idempotente del Outbox; actualmente no se reintenta.
        });
    }

    // Limpiar el carrito después de liberar la transacción evita tomar otra
    // conexión del pool mientras este checkout todavía conserva la suya.
    try {
      await this.cartService.clearCart(customerId, channel);
    } catch {
      // La orden confirmada no se revierte si falla esta limpieza secundaria.
    }

    // 7. Retornar DTO de resultado
    const createdOrder = await this.getOrderDtoById(orderId);
    if (!createdOrder) {
      throw new NotFoundException('No fue posible recuperar la orden creada.');
    }

    return {
      order: createdOrder,
      delivery: dto.delivery,
      paymentRedirectUrl: `/orders/${orderId}/payment`,
      outboxMessageId,
    };
  }

  private async findExistingCheckoutResult(
    idempotencyKey: string,
  ): Promise<CheckoutResultDto | null> {
    const orderRows: OrderRow[] = await this.dataSource.query(
      `SELECT * FROM "orders"."orders" WHERE "idempotency_key" = $1 LIMIT 1`,
      [idempotencyKey],
    );

    if (!orderRows || orderRows.length === 0) {
      return null;
    }

    const orderRow = orderRows[0];
    const order = await this.getOrderDtoById(orderRow.id);
    if (!order) return null;

    const deliveryRows: DeliveryRow[] = await this.dataSource.query(
      `SELECT * FROM "orders"."order_deliveries" WHERE "order_id" = $1 LIMIT 1`,
      [orderRow.id],
    );

    const delivery: DeliveryDetailsDto =
      deliveryRows && deliveryRows.length > 0
        ? {
            method: deliveryRows[0].method,
            recipientName: deliveryRows[0].recipient_name || undefined,
            phone: deliveryRows[0].phone || undefined,
            addressLine: deliveryRows[0].address_line || undefined,
            city: deliveryRows[0].city || undefined,
            department: deliveryRows[0].department || undefined,
            storeLocationId: deliveryRows[0].store_location_id || undefined,
            notes: deliveryRows[0].notes || undefined,
          }
        : { method: 'HOME_DELIVERY' };

    const outboxRows: Array<{ id: string }> = await this.dataSource.query(
      `SELECT "id" FROM "integration"."outbox_jobs"
       WHERE "job_type" = $1 AND "aggregate_type" = 'ORDER' AND "aggregate_id" = $2
       ORDER BY "created_at" ASC LIMIT 1`,
      [ORDER_PLACED_JOB_TYPE, orderRow.id],
    );

    const outboxMessageId =
      outboxRows && outboxRows.length > 0 ? outboxRows[0].id : null;

    return {
      order,
      delivery,
      paymentRedirectUrl: `/orders/${orderRow.id}/payment`,
      outboxMessageId,
    };
  }

  private async getOrderDtoById(orderId: string): Promise<OrderDto | null> {
    const orderRows: OrderRow[] = await this.dataSource.query(
      `SELECT * FROM "orders"."orders" WHERE "id" = $1 LIMIT 1`,
      [orderId],
    );
    if (!orderRows || orderRows.length === 0) return null;
    const order = orderRows[0];

    const itemRows = await this.dataSource.query(
      `SELECT * FROM "orders"."order_items" WHERE "order_id" = $1 ORDER BY "created_at" ASC`,
      [orderId],
    );

    const historyRows = await this.dataSource.query(
      `SELECT * FROM "orders"."order_status_history" WHERE "order_id" = $1 ORDER BY "created_at" ASC`,
      [orderId],
    );

    const items: OrderItemDto[] = itemRows.map((row: any) => ({
      id: row.id,
      skuId: row.sku_id,
      sku: row.sku,
      productName: row.product_name,
      quantity: row.quantity,
      unitPrice: {
        amountMinor: Math.round(Number(row.unit_price_amount) * 100),
        currency: row.unit_price_currency,
      },
      subtotal: {
        amountMinor: Math.round(Number(row.subtotal_amount) * 100),
        currency: row.subtotal_currency,
      },
      attributes: row.attributes || undefined,
    }));

    const history: OrderStatusHistoryDto[] = historyRows.map((row: any) => ({
      id: row.id,
      previousStatus: row.previous_status || undefined,
      newStatus: row.new_status,
      reason: row.reason || undefined,
      actorType: row.actor_role,
      actorId: row.actor_id,
      correlationId: row.correlation_id,
      createdAt: new Date(row.created_at).toISOString(),
    }));

    const totalMinor = Math.round(Number(order.total_amount) * 100);

    return {
      id: order.id,
      orderNumber: order.order_number,
      customerId: order.customer_id,
      channel: order.channel as any,
      reservationId: order.reservation_id || undefined,
      total: {
        amountMinor: totalMinor,
        currency: order.total_currency,
      },
      totalFormatted: `GTQ ${(totalMinor / 100).toFixed(2)}`,
      status: order.status as any,
      items,
      history,
      createdAt: new Date(order.created_at).toISOString(),
      updatedAt: new Date(order.updated_at).toISOString(),
    };
  }

  private generateOrderNumber(): string {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const randomSuffix = randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase();
    return `ORD-${year}${month}${day}-${randomSuffix}`;
  }
}
