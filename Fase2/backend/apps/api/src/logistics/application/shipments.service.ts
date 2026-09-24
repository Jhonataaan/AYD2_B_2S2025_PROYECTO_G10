import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { randomUUID } from 'crypto';
import type {
  AuthUserContext,
  LogiExpressWebhookDto,
  OperationContext,
  PaginatedShipmentsResponse,
  ShipmentDetailDto,
  ShipmentDispatchJobPayload,
  ShipmentFilterQueryDto,
  ShipmentItemDto,
  ShipmentStatus,
  ShipmentSummaryDto,
  TrackingEventDto,
  OrderStatus,
  ShipmentIncidentNotificationPayload,
} from '@sgo/contracts';
import { SHIPMENT_INCIDENT_NOTIFICATION_JOB_TYPE } from '@sgo/contracts';
import { OutboxService } from '@sgo/outbox';
import { LogiExpressHttpAdapter } from '../infrastructure/adapters/logiexpress-http.adapter.js';
import { ShipmentOriginResolverService } from './shipment-origin-resolver.service.js';
import {
  ORDER_USE_CASES,
  type OrderUseCases,
} from '../../orders/application/ports/order-use-cases.port.js';

const STATUS_HIERARCHY: Record<ShipmentStatus, number> = {
  GUIDE_PENDING: 1,
  PREPARING: 2,
  IN_TRANSIT: 3,
  DELIVERED: 4,
  INCIDENT: 3, // Puede ocurrir durante preparación o tránsito
};

@Injectable()
export class ShipmentsService {
  private readonly logger = new Logger(ShipmentsService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly originResolver: ShipmentOriginResolverService,
    private readonly logiexpressAdapter: LogiExpressHttpAdapter,
    @Inject(ORDER_USE_CASES) private readonly orders: OrderUseCases,
    private readonly outboxService: OutboxService,
  ) {}

  /**
   * Crea o despacha un shipment para una orden dada.
   * Regla de negocio crítica: Crear guía solo con pago aprobado y factura fiscal CERTIFIED.
   */
  async createShipmentForOrder(
    orderId: string,
    context?: OperationContext,
  ): Promise<ShipmentDetailDto> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      // 1. Validar existencia de la orden
      const orderRows = await queryRunner.query(
        `SELECT o."id", o."customer_id", o."status", o."channel",
                d."method" AS "delivery_type",
                d."address_line" AS "street_address",
                d."city",
                d."department",
                d."recipient_name" AS "contact_name",
                d."phone" AS "contact_phone",
                d."store_location_id" AS "store_id"
           FROM "orders"."orders" o
           LEFT JOIN "orders"."order_deliveries" d ON d."order_id" = o."id"
          WHERE o."id" = $1
          LIMIT 1`,
        [orderId],
      );

      const order = orderRows[0];
      if (!order) {
        throw new NotFoundException(`La orden ${orderId} no existe.`);
      }

      // 2. Comprobar si ya existe un shipment para esta orden
      const existingShipmentRows = await queryRunner.query(
        `SELECT "id" FROM "logistics"."shipments" WHERE "order_id" = $1 LIMIT 1`,
        [orderId],
      );
      if (existingShipmentRows.length > 0) {
        await queryRunner.rollbackTransaction();
        return this.getShipmentById(existingShipmentRows[0].id);
      }

      // 3. Regla fiscal: Verificar pago aprobado y factura CERTIFIED
      const paymentRows = await queryRunner.query(
        `SELECT "id", "status"
           FROM "payments"."payments"
          WHERE "order_id" = $1
          ORDER BY "created_at" DESC
          LIMIT 1`,
        [orderId],
      );
      const paymentApproved =
        paymentRows.length > 0 && paymentRows[0].status === 'APPROVED';

      const invoiceRows = await queryRunner.query(
        `SELECT "id", "status"
           FROM "billing"."invoices"
          WHERE "order_id" = $1
          ORDER BY "created_at" DESC
          LIMIT 1`,
        [orderId],
      );
      const invoiceCertified =
        invoiceRows.length > 0 && invoiceRows[0].status === 'CERTIFIED';

      if (!paymentApproved || !invoiceCertified) {
        throw new ConflictException(
          'No se puede emitir guía antes de que la orden tenga pago aprobado y factura fiscal CERTIFIED.',
        );
      }

      // 4. Obtener ítems de la orden
      const orderItems: Array<{
        id: string;
        sku_id: string;
        sku_code: string;
        quantity: number;
      }> = await queryRunner.query(
        `SELECT "id", "sku_id", "sku" AS "sku_code", "quantity"
           FROM "orders"."order_items"
          WHERE "order_id" = $1`,
        [orderId],
      );

      if (!orderItems || orderItems.length === 0) {
        throw new BadRequestException('La orden no contiene productos para despachar.');
      }

      // 5. Determinar método y origen de despacho mediante regla determinista
      const method: 'DELIVERY' | 'PICKUP' =
        order.delivery_type === 'STORE_PICKUP' ? 'PICKUP' : 'DELIVERY';

      const originResolution = await this.originResolver.resolveOrigin({
        method,
        targetStoreId: order.store_id || undefined,
        department: order.department || undefined,
        city: order.city || undefined,
        address: order.street_address || undefined,
        items: orderItems.map((it) => ({
          skuId: it.sku_id,
          quantity: Number(it.quantity),
        })),
      });

      // 6. Crear registro de shipment en estado GUIDE_PENDING
      const shipmentId = randomUUID();
      const recipientName = order.contact_name || 'Cliente SGO';
      const shippingAddress =
        method === 'PICKUP'
          ? `Recogida en tienda: ${originResolution.originLocationName}`
          : `${order.street_address || ''}, ${order.city || ''}, ${order.department || ''}`.trim();
      const phone = order.contact_phone || '50200000000';

      const metadata = {
        originResolutionAudit: originResolution.audit,
        channel: order.channel,
        createdAt: new Date().toISOString(),
      };

      await queryRunner.query(
        `INSERT INTO "logistics"."shipments" (
           "id", "order_id", "origin_location_id", "method", "status",
           "recipient_name", "shipping_address", "phone", "metadata", "created_at", "updated_at"
         ) VALUES ($1, $2, $3, $4, 'GUIDE_PENDING', $5, $6, $7, $8, now(), now())`,
        [
          shipmentId,
          orderId,
          originResolution.originLocationId,
          method,
          recipientName,
          shippingAddress,
          phone,
          JSON.stringify(metadata),
        ],
      );

      // 7. Insertar shipment_items
      for (const item of orderItems) {
        await queryRunner.query(
          `INSERT INTO "logistics"."shipment_items" (
             "id", "shipment_id", "order_item_id", "sku_id", "sku_code", "quantity", "created_at"
           ) VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, now())`,
          [shipmentId, item.id, item.sku_id, item.sku_code, item.quantity],
        );
      }

      // 8. Evento inicial en tracking_events
      await queryRunner.query(
        `INSERT INTO "logistics"."tracking_events" (
           "id", "shipment_id", "event_id", "status", "location", "description", "timestamp", "created_at"
         ) VALUES (gen_random_uuid(), $1, $2, 'GUIDE_PENDING', $3, $4, now(), now())`,
        [
          shipmentId,
          `EVT-INIT-${shipmentId}`,
          originResolution.originLocationName,
          method === 'PICKUP'
            ? `Orden preparada para recogida en tienda ${originResolution.originLocationName}.`
            : `Despacho asignado a origen ${originResolution.originLocationName}. En espera de emisión de guía LogiExpress.`,
        ],
      );

      // 9. Encolar trabajo Outbox para emisión de guía LogiExpress (si es DELIVERY)
      // Para PICKUP, se asigna código de recogida interno
      if (method === 'DELIVERY') {
        const outboxPayload: ShipmentDispatchJobPayload = {
          shipmentId,
          orderId,
          originLocationId: originResolution.originLocationId,
          recipientName,
          address: shippingAddress,
          phone,
          idempotencyKey: `SHIP-${shipmentId}`,
          correlationId: context?.correlationId || orderId,
        };

        await queryRunner.query(
          `INSERT INTO "integration"."outbox_jobs" (
             "job_type", "aggregate_type", "aggregate_id", "payload_version",
             "payload", "deduplication_key", "correlation_id"
           ) VALUES (
             'SHIPMENT_DISPATCH', 'SHIPMENT', $1, 1,
             $2::jsonb, $3, $4
           ) ON CONFLICT ("job_type", "deduplication_key") DO NOTHING`,
          [
            shipmentId,
            JSON.stringify(outboxPayload),
            `shipment-dispatch:${shipmentId}`,
            context?.correlationId || orderId,
          ],
        );
      } else {
        // En recogida directa en tienda, generamos número de guía/control interno
        const pickupCode = `PICKUP-${orderId.substring(0, 8).toUpperCase()}`;
        await queryRunner.query(
          `UPDATE "logistics"."shipments"
              SET "tracking_number" = $1, "status" = 'PREPARING', "updated_at" = now()
            WHERE "id" = $2`,
          [pickupCode, shipmentId],
        );
      }

      await queryRunner.commitTransaction();
      return this.getShipmentById(shipmentId);
    } catch (err) {
      await queryRunner.rollbackTransaction();
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  /**
   * Consulta paginada y filtrable para LOGISTICS y ADMIN
   */
  async listShipments(
    query: ShipmentFilterQueryDto,
  ): Promise<PaginatedShipmentsResponse> {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(query.limit) || 10));
    const offset = (page - 1) * limit;

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (query.status) {
      params.push(query.status);
      conditions.push(`s."status" = $${params.length}`);
    }

    if (query.method) {
      params.push(query.method);
      conditions.push(`s."method" = $${params.length}`);
    }

    if (query.search && query.search.trim() !== '') {
      params.push(`%${query.search.trim()}%`);
      const pIdx = params.length;
      conditions.push(
        `(s."tracking_number" ILIKE $${pIdx} OR s."order_id"::text ILIKE $${pIdx} OR s."recipient_name" ILIKE $${pIdx})`,
      );
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const countRows = await this.dataSource.query(
      `SELECT COUNT(*) AS total FROM "logistics"."shipments" s ${whereClause}`,
      params,
    );
    const total = Number(countRows[0]?.total ?? 0);

    const rows = await this.dataSource.query(
      `SELECT s."id", s."order_id", s."origin_location_id", l."name" AS origin_location_name,
              s."method", s."tracking_number", s."external_shipment_id", s."status",
              s."recipient_name", s."shipping_address", s."phone",
              (SELECT COUNT(*) FROM "logistics"."shipment_items" si WHERE si."shipment_id" = s."id") AS total_items,
              s."created_at", s."updated_at"
         FROM "logistics"."shipments" s
         LEFT JOIN "inventory"."locations" l ON l."id" = s."origin_location_id"
        ${whereClause}
        ORDER BY s."created_at" DESC
        LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset],
    );

    const data: ShipmentSummaryDto[] = rows.map((r: any) => ({
      id: r.id,
      orderId: r.order_id,
      originLocationId: r.origin_location_id,
      originLocationName: r.origin_location_name,
      method: r.method,
      trackingNumber: r.tracking_number,
      externalShipmentId: r.external_shipment_id,
      status: r.status,
      recipientName: r.recipient_name,
      shippingAddress: r.shipping_address,
      phone: r.phone,
      totalItems: Number(r.total_items ?? 0),
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    }));

    return { data, total, page, limit };
  }

  /**
   * Detalle completo por ID de shipment
   */
  async getShipmentById(shipmentId: string): Promise<ShipmentDetailDto> {
    const rows = await this.dataSource.query(
      `SELECT s."id", s."order_id", s."origin_location_id", l."name" AS origin_location_name,
              s."method", s."tracking_number", s."external_shipment_id", s."status",
              s."recipient_name", s."shipping_address", s."phone", s."metadata",
              s."created_at", s."updated_at"
         FROM "logistics"."shipments" s
         LEFT JOIN "inventory"."locations" l ON l."id" = s."origin_location_id"
        WHERE s."id" = $1
        LIMIT 1`,
      [shipmentId],
    );

    const row = rows[0];
    if (!row) {
      throw new NotFoundException(`El envío con ID ${shipmentId} no fue encontrado.`);
    }

    const itemRows = await this.dataSource.query(
      `SELECT "id", "shipment_id", "order_item_id", "sku_id", "sku_code", "quantity"
         FROM "logistics"."shipment_items"
        WHERE "shipment_id" = $1
        ORDER BY "created_at" ASC`,
      [shipmentId],
    );

    const eventRows = await this.dataSource.query(
      `SELECT "id", "shipment_id", "event_id", "status", "location", "description",
              "timestamp", "raw_payload", "created_at"
         FROM "logistics"."tracking_events"
        WHERE "shipment_id" = $1
        ORDER BY "timestamp" ASC`,
      [shipmentId],
    );

    const items: ShipmentItemDto[] = itemRows.map((it: any) => ({
      id: it.id,
      shipmentId: it.shipment_id,
      orderItemId: it.order_item_id,
      skuId: it.sku_id,
      skuCode: it.sku_code,
      quantity: Number(it.quantity),
    }));

    const trackingEvents: TrackingEventDto[] = eventRows.map((e: any) => ({
      id: e.id,
      shipmentId: e.shipment_id,
      eventId: e.event_id,
      status: e.status,
      location: e.location,
      description: e.description,
      timestamp: new Date(e.timestamp).toISOString(),
      rawPayload: e.raw_payload || {},
      createdAt: new Date(e.created_at).toISOString(),
    }));

    return {
      id: row.id,
      orderId: row.order_id,
      originLocationId: row.origin_location_id,
      originLocationName: row.origin_location_name,
      method: row.method,
      trackingNumber: row.tracking_number,
      externalShipmentId: row.external_shipment_id,
      status: row.status,
      recipientName: row.recipient_name,
      shippingAddress: row.shipping_address,
      phone: row.phone,
      totalItems: items.reduce((sum, it) => sum + it.quantity, 0),
      items,
      trackingEvents,
      metadata: row.metadata || {},
      createdAt: new Date(row.created_at).toISOString(),
      updatedAt: new Date(row.updated_at).toISOString(),
    };
  }

  /**
   * Consulta protegida para clientes: solo puede ver el shipment de su propia orden
   */
  async getShipmentByOrderId(
    orderId: string,
    user: AuthUserContext,
  ): Promise<ShipmentDetailDto> {
    const orderRows = await this.dataSource.query(
      `SELECT "id", "customer_id" FROM "orders"."orders" WHERE "id" = $1 LIMIT 1`,
      [orderId],
    );
    const order = orderRows[0];
    if (!order) {
      throw new NotFoundException(`La orden ${orderId} no existe.`);
    }

    const isStaff = user.roles.some((r) =>
      ['LOGISTICS', 'ADMIN', 'CALL_CENTER'].includes(r),
    );
    const isOwner =
      order.customer_id === user.id ||
      (user.customerId && order.customer_id === user.customerId);

    if (!isStaff && !isOwner) {
      throw new ForbiddenException(
        'No tienes permisos para consultar el rastreo de esta orden.',
      );
    }

    const shipmentRows = await this.dataSource.query(
      `SELECT "id" FROM "logistics"."shipments" WHERE "order_id" = $1 LIMIT 1`,
      [orderId],
    );
    if (!shipmentRows || shipmentRows.length === 0) {
      throw new NotFoundException(
        `Aún no se ha generado guía o despacho para la orden ${orderId}.`,
      );
    }

    return this.getShipmentById(shipmentRows[0].id);
  }

  /**
   * Reintenta el despacho manualmente en caso de timeout o incidencia recuperable
   */
  async retryDispatch(
    shipmentId: string,
    context?: OperationContext,
  ): Promise<ShipmentDetailDto> {
    const shipment = await this.getShipmentById(shipmentId);

    if (shipment.status !== 'GUIDE_PENDING' && shipment.status !== 'INCIDENT') {
      throw new BadRequestException(
        `Solo es posible reintentar despachos en estado GUIDE_PENDING o INCIDENT. Estado actual: ${shipment.status}`,
      );
    }

    const outboxPayload: ShipmentDispatchJobPayload = {
      shipmentId: shipment.id,
      orderId: shipment.orderId,
      originLocationId: shipment.originLocationId,
      recipientName: shipment.recipientName,
      address: shipment.shippingAddress,
      phone: shipment.phone,
      idempotencyKey: `RETRY-${shipment.id}-${Date.now()}`,
      correlationId: context?.correlationId || shipment.orderId,
    };

    await this.dataSource.query(
      `INSERT INTO "integration"."outbox_jobs" (
         "job_type", "aggregate_type", "aggregate_id", "payload_version",
         "payload", "deduplication_key", "correlation_id"
       ) VALUES (
         'SHIPMENT_DISPATCH', 'SHIPMENT', $1, 1,
         $2::jsonb, $3, $4
       ) ON CONFLICT ("job_type", "deduplication_key") DO NOTHING`,
      [
        shipment.id,
        JSON.stringify(outboxPayload),
        `shipment-dispatch-retry:${shipment.id}:${Date.now()}`,
        context?.correlationId || shipment.orderId,
      ],
    );

    await this.dataSource.query(
      `UPDATE "logistics"."shipments"
          SET "status" = 'GUIDE_PENDING', "updated_at" = now()
        WHERE "id" = $1`,
      [shipment.id],
    );

    return this.getShipmentById(shipment.id);
  }

  /**
   * Manejador de Webhook de LogiExpress:
   * - Valida firma criptográfica HMAC-SHA256
   * - Deduplica por eventId (ignora eventos duplicados sin repetir transiciones)
   * - Previene transiciones de estado fuera de orden
   */
  async handleWebhook(
    payload: LogiExpressWebhookDto,
    signature: string,
    rawBody: string | Buffer,
  ): Promise<{ deduplicated?: boolean; processed?: boolean; message: string; newStatus?: ShipmentStatus }> {
    // 1. Validar firma criptográfica
    const isValid = this.logiexpressAdapter.validateWebhook(rawBody, signature);
    if (!isValid) {
      this.logger.warn(`Intento de webhook con firma inválida. Evento: ${payload.eventId}`);
      throw new UnauthorizedException('Firma HMAC de webhook no coincide con el secreto configurado.');
    }

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      // 2. Deduplicación por eventId
      const existingEvents = await queryRunner.query(
        `SELECT "id", "shipment_id", "status" FROM "logistics"."tracking_events" WHERE "event_id" = $1 LIMIT 1`,
        [payload.eventId],
      );
      if (existingEvents.length > 0) {
        this.logger.log(`Webhook deduplicado: eventId ${payload.eventId} ya fue procesado anteriormente.`);
        await queryRunner.rollbackTransaction();
        return {
          deduplicated: true,
          message: 'Evento ya procesado previamente. No se duplicaron transiciones.',
          newStatus: existingEvents[0].status as ShipmentStatus,
        };
      }

      // 3. Identificar el shipment por tracking_number o external_shipment_id
      const trackingCode = payload.trackingId || '';
      const externalId = payload.shipmentId || payload.externalShipmentId || '';

      const shipmentRows = await queryRunner.query(
        `SELECT s."id", s."order_id", s."status"
           FROM "logistics"."shipments" s
          WHERE s."tracking_number" = $1 OR s."external_shipment_id" = $2
          LIMIT 1`,
        [trackingCode, externalId],
      );

      const shipment = shipmentRows[0];
      if (!shipment) {
        this.logger.warn(`Webhook recibido para guía/envío desconocido: ${trackingCode} / ${externalId}`);
        await queryRunner.rollbackTransaction();
        return {
          processed: false,
          message: `Envío no encontrado con tracking ${trackingCode} o ID externo ${externalId}.`,
        };
      }

      // 4. Mapear estado entrante a ShipmentStatus
      let nextStatus: ShipmentStatus = 'PREPARING';
      const rawStatus = (payload.status || '').toUpperCase();
      if (rawStatus === 'IN_TRANSIT') {
        nextStatus = 'IN_TRANSIT';
      } else if (rawStatus === 'DELIVERED') {
        nextStatus = 'DELIVERED';
      } else if (rawStatus === 'INCIDENT' || rawStatus === 'REJECTED') {
        nextStatus = 'INCIDENT';
      } else if (rawStatus === 'PREPARING' || rawStatus === 'CREATED') {
        nextStatus = 'PREPARING';
      }

      // 5. Control de estados desordenados: un evento previo no debe degradar un estado terminal o más avanzado
      const currentRank = STATUS_HIERARCHY[shipment.status as ShipmentStatus] ?? 0;
      const nextRank = STATUS_HIERARCHY[nextStatus] ?? 0;

      let shouldUpdateShipmentStatus = true;
      if (shipment.status === 'DELIVERED') {
        // Estado final alcanzado, no puede regresar a IN_TRANSIT ni PREPARING
        shouldUpdateShipmentStatus = false;
      } else if (nextStatus !== 'INCIDENT' && nextRank < currentRank) {
        // Evento desordenado que llegó tarde (ej. PREPARING después de IN_TRANSIT)
        shouldUpdateShipmentStatus = false;
      }

      const eventDesc =
        payload.description ||
        payload.reason ||
        (nextStatus === 'IN_TRANSIT'
          ? 'El paquete se encuentra en tránsito con el transportista.'
          : nextStatus === 'DELIVERED'
          ? 'El paquete ha sido entregado exitosamente al destinatario.'
          : nextStatus === 'INCIDENT'
          ? `Incidencia reportada por el transportista: ${payload.reason || 'Sin detalles'}`
          : 'Guía generada y en preparación de despacho.');

      // El historial de orden, el Outbox y el tracking comparten una sola transacción.
      if (shouldUpdateShipmentStatus) {
        if (
          nextStatus === 'PREPARING' ||
          nextStatus === 'IN_TRANSIT' ||
          nextStatus === 'DELIVERED'
        ) {
          await this.advanceOrderStatusFromShipment(
            shipment.order_id,
            nextStatus,
            payload.eventId,
            queryRunner.manager,
          );
        }

        if (nextStatus === 'INCIDENT') {
          const orderRows: Array<{
            customer_id: string;
            order_number: string;
          }> = await queryRunner.query(
            `SELECT "customer_id", "order_number"
               FROM "orders"."orders"
              WHERE "id" = $1
              LIMIT 1`,
            [shipment.order_id],
          );
          const order = orderRows[0];
          if (!order) {
            throw new NotFoundException(
              `No se encontró la orden asociada al envío ${shipment.id}.`,
            );
          }

          const notificationPayload: ShipmentIncidentNotificationPayload = {
            shipmentId: shipment.id,
            orderId: shipment.order_id,
            userId: order.customer_id,
            orderNumber: order.order_number,
            status: 'INCIDENT',
          };
          await this.outboxService.enqueue(queryRunner.manager, {
            jobType: SHIPMENT_INCIDENT_NOTIFICATION_JOB_TYPE,
            aggregateType: 'SHIPMENT',
            aggregateId: shipment.id,
            payloadVersion: 1,
            payload: notificationPayload,
            deduplicationKey: `shipment-incident:${payload.eventId}`,
            correlationId: `logiexpress:${payload.eventId}`,
          });
        }

        await queryRunner.query(
          `UPDATE "logistics"."shipments"
              SET "status" = $1, "updated_at" = now()
            WHERE "id" = $2`,
          [nextStatus, shipment.id],
        );
      }

      await queryRunner.query(
        `INSERT INTO "logistics"."tracking_events" (
           "id", "shipment_id", "event_id", "status", "location", "description",
           "timestamp", "raw_payload", "created_at"
         ) VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, now())`,
        [
          shipment.id,
          payload.eventId,
          nextStatus,
          payload.location || null,
          eventDesc,
          payload.timestamp ? new Date(payload.timestamp) : new Date(),
          JSON.stringify(payload),
        ],
      );

      await queryRunner.commitTransaction();
      return {
        processed: true,
        message: 'Evento de tracking procesado exitosamente.',
        newStatus: shouldUpdateShipmentStatus ? nextStatus : (shipment.status as ShipmentStatus),
      };
      } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  private async advanceOrderStatusFromShipment(
    orderId: string,
    targetStatus: Extract<OrderStatus, 'PREPARING' | 'IN_TRANSIT' | 'DELIVERED'>,
    eventId: string,
    transactionManager: EntityManager,
  ): Promise<void> {
    const orders: Array<{ status: OrderStatus }> = await transactionManager.query(
      `SELECT "status" FROM "orders"."orders" WHERE "id" = $1 LIMIT 1`,
      [orderId],
    );
    const currentStatus = orders[0]?.status;
    const progress: OrderStatus[] = [
      'CONFIRMED',
      'PREPARING',
      'IN_TRANSIT',
      'DELIVERED',
    ];
    const currentIndex = progress.indexOf(currentStatus as OrderStatus);
    const targetIndex = progress.indexOf(targetStatus);

    if (currentIndex < 0) {
      throw new ConflictException(
        `No se puede sincronizar el envío con la orden ${orderId} en estado ${currentStatus ?? 'desconocido'}.`,
      );
    }
    if (currentIndex >= targetIndex) return;

    const context: OperationContext = {
      actorId: 'SYSTEM',
      correlationId: `logiexpress:${eventId}`,
    };
    for (const nextStatus of progress.slice(currentIndex + 1, targetIndex + 1)) {
      await this.orders.transitionOrderStatus(
        orderId,
        nextStatus,
        context,
        `Actualización automática recibida de LogiExpress (${eventId})`,
        transactionManager,
      );
    }
  }
}
