import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { randomUUID } from 'crypto';
import {
  CREDIT_APPLICATION_PORT,
  CREDIT_ELIGIBILITY_PORT,
  ERP_SALE_REGISTRATION_JOB_TYPE,
  INVENTORY_RESERVATION_PORT,
  ORDER_PLACED_JOB_TYPE,
  PAYMENT_PORT,
  type AuthUserContext,
  type CheckoutPaymentMode,
  type CheckoutResultDto,
  type CreateCheckoutDto,
  type CreditApplicationPort,
  type CreditApplicationResultV1,
  type CreditEligibilityPort,
  type CreditEligibilityResultV1,
  type DeliveryDetailsDto,
  type ErpSaleRegistrationJobPayload,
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
import type { CartChannel } from '../../cart/domain/cart.types.js';
import {
  ORDER_USE_CASES,
  type OrderUseCases,
} from '../../orders/application/ports/order-use-cases.port.js';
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

/** inventory.reservations.id es UUID: otro formato no se consulta. */
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const IDEMPOTENCY_KEY_REUSED =
  'La llave de idempotencia ya se usó con otra solicitud.';

/**
 * ¿La repetición pide lo mismo que la orden ya creada con esa llave? Compara lo
 * que se conserva de la solicitud original: modalidad inicial, canal, entrega y
 * reserva indicada. El carrito ya se vació, así que no puede compararse.
 */
function isSameCheckoutRequest(
  dto: CreateCheckoutDto,
  orderRow: OrderRow,
  order: OrderDto,
  deliveryRow: DeliveryRow | undefined,
): boolean {
  const initialStatus = order.history[0]?.newStatus ?? orderRow.status;
  const storedMode: CheckoutPaymentMode =
    initialStatus === 'CREDIT_PENDING' ? 'CREDIT_30_DAYS' : 'PAYKLIK';
  const requestedMode: CheckoutPaymentMode =
    dto.paymentMode === 'CREDIT_30_DAYS' ? 'CREDIT_30_DAYS' : 'PAYKLIK';
  if (storedMode !== requestedMode) return false;
  if ((dto.channel || 'WEB') !== orderRow.channel) return false;
  if (dto.reservationId && dto.reservationId !== orderRow.reservation_id) {
    return false;
  }
  if (!deliveryRow) return true;
  const delivery = dto.delivery ?? ({} as DeliveryDetailsDto);
  return (
    delivery.method === deliveryRow.method &&
    (delivery.recipientName || null) === (deliveryRow.recipient_name || null) &&
    (delivery.phone || null) === (deliveryRow.phone || null) &&
    (delivery.addressLine || null) === (deliveryRow.address_line || null) &&
    (delivery.city || null) === (deliveryRow.city || null) &&
    (delivery.department || null) === (deliveryRow.department || null) &&
    (delivery.storeLocationId || null) ===
      (deliveryRow.store_location_id || null) &&
    (delivery.notes || null) === (deliveryRow.notes || null)
  );
}

@Injectable()
export class CheckoutService implements CheckoutUseCases {
  private readonly logger = new Logger(CheckoutService.name);

  constructor(
    private readonly dataSource: DataSource,
    @Inject(CART_USE_CASES) private readonly cartService: CartUseCases,
    @Inject(INVENTORY_RESERVATION_PORT)
    private readonly reservationPort: InventoryReservationPort,
    @Inject(PAYMENT_PORT)
    private readonly paymentPort: PaymentPort,
    @Inject(CREDIT_ELIGIBILITY_PORT)
    private readonly creditEligibilityPort: CreditEligibilityPort,
    @Inject(CREDIT_APPLICATION_PORT)
    private readonly creditApplicationPort: CreditApplicationPort,
    @Inject(ORDER_USE_CASES)
    private readonly ordersService: OrderUseCases,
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
    const existingResult = await this.findExistingCheckoutResult(
      idempotencyKey,
      user,
      dto,
    );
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
    if (reservationId) {
      await this.assertOwnActiveReservation(reservationId, user);
    } else {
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

    // Modalidad de pago seleccionada
    const paymentMode: CheckoutPaymentMode =
      dto.paymentMode === 'CREDIT_30_DAYS' ? 'CREDIT_30_DAYS' : 'PAYKLIK';

    // 4.1 Si la modalidad es crédito, evaluar elegibilidad antes de abrir la transacción
    if (paymentMode === 'CREDIT_30_DAYS') {
      const eligibility = await this.creditEligibilityPort.evaluateEligibility(
        {
          customerId,
          orderId: '',
          amount: snapshot.total,
        },
        context,
      );

      if (eligibility.status === 'INELIGIBLE') {
        const reasons =
          eligibility.publicReasonCodes.length > 0
            ? eligibility.publicReasonCodes.join(', ')
            : 'No cumple con las políticas de crédito vigentes';
        throw new BadRequestException(
          `El cliente no es elegible para compra a crédito de 30 días (${reasons}). Por favor utiliza la pasarela PayKlik.`,
        );
      }

      if (eligibility.status === 'INDETERMINATE') {
        throw new BadRequestException(
          'La evaluación de crédito no está disponible temporalmente. Puedes continuar tu pedido con PayKlik.',
        );
      }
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
    const initialStatus =
      paymentMode === 'CREDIT_30_DAYS' ? 'CREDIT_PENDING' : 'PENDING_PAYMENT';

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
          initialStatus,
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
      const statusReason =
        paymentMode === 'CREDIT_30_DAYS'
          ? 'Orden creada exitosamente con solicitud de crédito a 30 días'
          : 'Orden creada exitosamente mediante checkout orquestado';

      await queryRunner.query(
        `INSERT INTO "orders"."order_status_history" (
          "id", "order_id", "previous_status", "new_status", "actor_id", "actor_role",
          "reason", "correlation_id", "created_at"
        ) VALUES ($1, $2, NULL, $3, $4, 'CUSTOMER', $5, $6, now())`,
        [
          randomUUID(),
          orderId,
          initialStatus,
          user.id,
          statusReason,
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

      const erpSalePayload: ErpSaleRegistrationJobPayload = {
        orderId,
        customerId,
        amountMinor: snapshot.total.amountMinor,
        currency: totalCurrency,
        occurredAt: new Date().toISOString(),
      };
      await this.outboxService.enqueue(queryRunner.manager, {
        jobType: ERP_SALE_REGISTRATION_JOB_TYPE,
        aggregateType: 'ORDER',
        aggregateId: orderId,
        payloadVersion: 1,
        payload: erpSalePayload,
        deduplicationKey: `erp-sale-registration:${orderId}`,
        correlationId,
      });

      // Consumir antes de confirmar: si la reserva ya no es consumible, la
      // orden se revierte en lugar de quedar creada sin stock reservado.
      if (reservationId) {
        await this.reservationPort.consume(reservationId, context);
      }

      await queryRunner.commitTransaction();
    } catch (err: any) {
      await queryRunner.rollbackTransaction();

      // Colisión concurrente por Idempotency-Key
      if (err?.code === '23505' && idempotencyKey) {
        const existing = await this.findExistingCheckoutResult(
          idempotencyKey,
          user,
          dto,
        );
        if (existing) {
          return existing;
        }
      }

      throw err;
    } finally {
      await queryRunner.release();
    }

    // 6. Acciones post-commit (fuera de la transacción de BD)
    try {
      await this.cartService.clearCart(customerId, channel);
    } catch {
      // La orden confirmada no se revierte si falla esta limpieza secundaria.
    }

    // 7. Si es compra a crédito, registrar solicitud de crédito asíncrona
    let creditApplication: CreditApplicationResultV1 | null = null;
    if (paymentMode === 'CREDIT_30_DAYS') {
      try {
        creditApplication = await this.creditApplicationPort.createApplication({
          orderId,
          customerId: user.id,
          amount: snapshot.total,
          context: {
            ...context,
            idempotencyKey,
          },
        });
      } catch (err) {
        // Solo el código o el nombre del error: su mensaje puede traer valores de la BD.
        const code =
          (err as { code?: unknown })?.code ??
          (err instanceof Error ? err.name : 'desconocido');
        this.logger.error(
          `Error al crear solicitud de crédito para orden ${orderId} (código ${String(code)}, correlationId ${correlationId})`,
        );
      }
    }

    // 8. Retornar DTO de resultado
    const createdOrder = await this.getOrderDtoById(orderId);
    if (!createdOrder) {
      throw new NotFoundException('No fue posible recuperar la orden creada.');
    }

    const paymentRedirectUrl =
      paymentMode === 'CREDIT_30_DAYS'
        ? `/orders/${orderId}`
        : `/orders/${orderId}/payment`;

    return {
      order: createdOrder,
      delivery: dto.delivery,
      paymentRedirectUrl,
      outboxMessageId,
      paymentMode,
      creditApplication,
    };
  }

  async checkCreditEligibility(
    user: AuthUserContext,
    channel: CartChannel = 'WEB',
  ): Promise<CreditEligibilityResultV1> {
    const customerId = user.customerId || user.id;
    const cart = await this.cartService.getOrCreateCart(customerId, channel);
    if (!cart.snapshot || !cart.snapshot.items || cart.snapshot.items.length === 0) {
      throw new BadRequestException(
        'El carrito está vacío. Agrega productos para evaluar la elegibilidad de crédito.',
      );
    }

    return this.creditEligibilityPort.evaluateEligibility(
      {
        customerId,
        orderId: '',
        amount: cart.snapshot.total,
      },
      {
        actorId: user.id,
        correlationId: randomUUID(),
      },
    );
  }

  async getCreditApplication(
    orderId: string,
    user: AuthUserContext,
  ): Promise<CreditApplicationResultV1 | null> {
    const order = await this.getOrderDtoById(orderId);
    if (!order) {
      throw new NotFoundException(`La orden con id ${orderId} no fue encontrada.`);
    }

    const isOwner =
      order.customerId === user.id ||
      (Boolean(user.customerId) && order.customerId === user.customerId);
    const isStaff =
      user.roles.includes('CALL_CENTER') || user.roles.includes('ADMIN');

    if (!isOwner && !isStaff) {
      throw new ForbiddenException(
        'No tienes permiso para consultar esta solicitud de crédito.',
      );
    }

    // Ya autorizado: la solicitud guarda el users.id del dueño de la orden.
    return this.creditApplicationPort.getApplicationByOrderId(
      orderId,
      order.customerId,
    );
  }

  async switchToPayklik(
    orderId: string,
    user: AuthUserContext,
    context: OperationContext,
  ): Promise<OrderDto> {
    const order = await this.getOrderDtoById(orderId);
    if (!order) {
      throw new NotFoundException(`La orden con id ${orderId} no fue encontrada.`);
    }

    const isOwner =
      order.customerId === user.id ||
      (Boolean(user.customerId) && order.customerId === user.customerId);
    const isStaff =
      user.roles.includes('CALL_CENTER') || user.roles.includes('ADMIN');

    if (!isOwner && !isStaff) {
      throw new ForbiddenException(
        'No tienes permiso para cambiar la modalidad de pago de esta orden.',
      );
    }

    if (order.status !== 'CREDIT_PENDING') {
      throw new BadRequestException(
        `Solo se puede cambiar a PayKlik una orden en estado CREDIT_PENDING (estado actual: ${order.status}).`,
      );
    }

    return this.ordersService.transitionOrderStatus(
      orderId,
      'PENDING_PAYMENT',
      context,
      'Cliente cambió la modalidad de pago a PayKlik tras fallo o descarte de crédito.',
    );
  }

  private async findExistingCheckoutResult(
    idempotencyKey: string,
    user: AuthUserContext,
    dto: CreateCheckoutDto,
  ): Promise<CheckoutResultDto | null> {
    const orderRows: OrderRow[] = await this.dataSource.query(
      `SELECT * FROM "orders"."orders" WHERE "idempotency_key" = $1 LIMIT 1`,
      [idempotencyKey],
    );

    if (!orderRows || orderRows.length === 0) {
      return null;
    }

    const orderRow = orderRows[0];
    // La llave es única en todo el sistema: la orden de otro cliente responde
    // 409 sin datos, igual que una solicitud distinta del mismo cliente.
    if (orderRow.customer_id !== user.id) {
      throw new ConflictException(IDEMPOTENCY_KEY_REUSED);
    }
    const order = await this.getOrderDtoById(orderRow.id);
    if (!order) return null;

    const deliveryRows: DeliveryRow[] = await this.dataSource.query(
      `SELECT * FROM "orders"."order_deliveries" WHERE "order_id" = $1 LIMIT 1`,
      [orderRow.id],
    );
    if (!isSameCheckoutRequest(dto, orderRow, order, deliveryRows?.[0])) {
      throw new ConflictException(IDEMPOTENCY_KEY_REUSED);
    }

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

    const isCredit = orderRow.status === 'CREDIT_PENDING';
    const paymentMode: CheckoutPaymentMode = isCredit
      ? 'CREDIT_30_DAYS'
      : 'PAYKLIK';
    const creditApplication = isCredit
      ? await this.creditApplicationPort.getApplicationByOrderId(
          orderRow.id,
          orderRow.customer_id,
        )
      : null;

    return {
      order,
      delivery,
      paymentRedirectUrl: isCredit
        ? `/orders/${orderRow.id}`
        : `/orders/${orderRow.id}/payment`,
      outboxMessageId,
      paymentMode,
      creditApplication,
    };
  }

  /**
   * La reserva enviada en el cuerpo debe existir, ser del usuario y seguir
   * ACTIVE y vigente. Ajena e inexistente responden igual: no revela si existe.
   */
  private async assertOwnActiveReservation(
    reservationId: string,
    user: AuthUserContext,
  ): Promise<void> {
    const rows: Array<{ customer_id: string; status: string; expires_at: Date }> =
      UUID_PATTERN.test(reservationId)
        ? await this.dataSource.query(
            `SELECT "customer_id", "status", "expires_at"
             FROM "inventory"."reservations" WHERE "id" = $1`,
            [reservationId],
          )
        : [];
    const reservation = rows[0];
    if (
      !reservation ||
      reservation.customer_id !== user.id ||
      reservation.status !== 'ACTIVE' ||
      new Date(reservation.expires_at).getTime() <= Date.now()
    ) {
      throw new ConflictException(
        'La reserva indicada no existe, no es tuya o ya no está activa (RESERVATION_EXPIRED). Vuelve a reservar tu carrito.',
      );
    }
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
