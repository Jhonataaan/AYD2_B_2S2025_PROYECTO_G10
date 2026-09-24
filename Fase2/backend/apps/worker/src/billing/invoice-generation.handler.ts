import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { randomUUID } from 'crypto';
import {
  INVENTORY_FULFILLMENT_PORT,
  INVOICE_GENERATION_JOB_TYPE,
  type FiscalDocumentRequest,
  type FiscalDocumentResult,
  type InventoryFulfillmentPort,
  type InvoiceGenerationJobPayload,
  type ShipmentDispatchJobPayload,
} from '@sgo/contracts';
import {
  OutboxJobError,
  type OutboxJobHandler,
  type OutboxJobMessage,
} from '@sgo/outbox';
import { SatHttpAdapter } from '../../../../apps/api/src/admin/sat-simulator/adapters/sat-http.adapter.js';

@Injectable()
export class InvoiceGenerationHandler implements OutboxJobHandler {
  readonly jobType = INVOICE_GENERATION_JOB_TYPE;
  private readonly logger = new Logger(InvoiceGenerationHandler.name);
  private readonly satAdapter: SatHttpAdapter;

  constructor(
    private readonly dataSource: DataSource,
    configService: ConfigService,
    @Inject(INVENTORY_FULFILLMENT_PORT)
    private readonly inventoryFulfillment: InventoryFulfillmentPort,
  ) {
    this.satAdapter = new SatHttpAdapter(configService);
  }

  async handle(
    job: OutboxJobMessage,
    _context: { signal: AbortSignal },
  ): Promise<void> {
    const payload = this.parsePayload(job);
    this.logger.log(
      `Procesando certificación fiscal para factura ${payload.invoiceId} (Orden ${payload.orderId})`,
    );

    // 1. Obtener items de la orden para construir el DTE
    const items = await this.dataSource.query(
      `SELECT "sku", "product_name", "quantity", "unit_price_amount", "subtotal_amount"
         FROM "orders"."order_items"
        WHERE "order_id" = $1`,
      [payload.orderId],
    );

    // 2. Construir XML demostrativo
    const xml = this.buildDemoDteXml(payload, items);

    // 3. Registrar estado SENT e incrementar contador de intentos
    await this.dataSource.query(
      `UPDATE "billing"."invoices"
          SET "status" = 'SENT',
              "xml" = $1,
              "attempts" = "attempts" + 1,
              "updated_at" = now()
        WHERE "id" = $2`,
      [xml, payload.invoiceId],
    );

    await this.dataSource.query(
      `INSERT INTO "billing"."invoice_attempts" (
         "invoice_id", "attempt_number", "status", "request_payload"
       ) VALUES ($1, (SELECT "attempts" FROM "billing"."invoices" WHERE "id" = $1), 'SENT', $2)`,
      [payload.invoiceId, JSON.stringify({ xml, idempotencyKey: payload.idempotencyKey })],
    );

    // 4. Invocar el SAT Adapter con FiscalDocumentRequest
    const certRequest: FiscalDocumentRequest = {
      orderId: payload.orderId,
      customerTaxId: payload.taxId,
      total: {
        amountMinor: Math.round(Number(payload.totalAmount) * 100),
        currency: payload.currency,
      },
      xml,
      idempotencyKey: payload.idempotencyKey,
    };

    const result: FiscalDocumentResult = await this.satAdapter.certify(certRequest);

    if (result.status === 'CERTIFIED') {
      this.logger.log(
        `Factura ${payload.invoiceId} CERTIFICADA: ${result.series}-${result.documentNumber} (${result.authorizationCode})`,
      );

      const pickupToFulfill = await this.dataSource.transaction(async (manager) => {
        await manager.query(
          `UPDATE "billing"."invoices"
              SET "status" = 'CERTIFIED',
                  "series" = $1,
                  "document_number" = $2,
                  "authorization_number" = $3,
                  "hash" = $4,
                  "certified_at" = now(),
                  "raw_response" = $5,
                  "updated_at" = now()
            WHERE "id" = $6`,
          [
            result.series,
            result.documentNumber,
            result.authorizationCode,
            result.hash,
            JSON.stringify(result),
            payload.invoiceId,
          ],
        );

        // Desbloquear la orden: PENDING_FISCAL o PAID -> CONFIRMED
        await manager.query(
          `UPDATE "orders"."orders"
              SET "status" = 'CONFIRMED', "updated_at" = now()
            WHERE "id" = $1 AND "status" IN ('PENDING_FISCAL', 'PAID')`,
          [payload.orderId],
        );

        await manager.query(
            `INSERT INTO "orders"."order_status_history" (
               "id", "order_id", "previous_status", "new_status", "actor_id",
               "actor_role", "reason", "correlation_id"
             ) VALUES (gen_random_uuid(), $1, 'PAID', 'CONFIRMED', 'SYSTEM', 'SYSTEM', $2, $3)`,
            [
              payload.orderId,
              `Factura fiscal certificada (${result.series}-${result.documentNumber}). Orden lista para preparación y despacho.`,
              job.correlationId ?? payload.idempotencyKey ?? payload.orderId,
            ],
        );

        // Crear automáticamente el despacho para la orden confirmada si no existe
        const existingShipments = await manager.query(
          `SELECT s."id", s."method", s."status", o."reservation_id"
             FROM "logistics"."shipments" s
             LEFT JOIN "orders"."orders" o ON o."id" = s."order_id"
            WHERE s."order_id" = $1
            LIMIT 1`,
          [payload.orderId],
        );

        if (existingShipments.length > 0) {
          const existingShipment = existingShipments[0];
          if (
            existingShipment.method === 'PICKUP' &&
            existingShipment.status === 'PREPARING'
          ) {
            return {
              shipmentId: existingShipment.id as string,
              reservationId: (existingShipment.reservation_id as string | null) ?? null,
            };
          }
          return undefined;
        }

        if (existingShipments.length === 0) {
          const deliveryRows = await manager.query(
            `SELECT d."method", d."address_line", d."city", d."department",
                    d."recipient_name", d."phone", d."store_location_id",
                    o."reservation_id"
               FROM "orders"."orders" o
               LEFT JOIN "orders"."order_deliveries" d ON d."order_id" = o."id"
              WHERE o."id" = $1
              LIMIT 1`,
            [payload.orderId],
          );
          const del = deliveryRows[0];
          const isPickup = del?.method === 'STORE_PICKUP';
          const originLocationId = isPickup ? (del?.store_location_id || 'STORE-01') : 'DC-01';
          const recipientName = del?.recipient_name || payload.customerName || 'Cliente SGO';
          const address = isPickup
            ? `Recogida en tienda: ${originLocationId}`
            : `${del?.address_line || ''}, ${del?.city || ''}, ${del?.department || ''}`.trim();
          const phone = del?.phone || '50200000000';
          const shipmentId = randomUUID();

          await manager.query(
            `INSERT INTO "logistics"."shipments" (
               "id", "order_id", "origin_location_id", "method", "status",
               "recipient_name", "shipping_address", "phone", "metadata", "created_at", "updated_at"
             ) VALUES ($1, $2, $3, $4, 'GUIDE_PENDING', $5, $6, $7, $8, now(), now())`,
            [
              shipmentId,
              payload.orderId,
              originLocationId,
              isPickup ? 'PICKUP' : 'DELIVERY',
              recipientName,
              address,
              phone,
              JSON.stringify({ triggeredBy: 'INVOICE_CERTIFIED', invoiceId: payload.invoiceId }),
            ],
          );

          // Copiar ítems de la orden a shipment_items
          const orderItems = await manager.query(
            `SELECT "id", "sku_id", "sku" AS "sku_code", "quantity"
               FROM "orders"."order_items"
              WHERE "order_id" = $1`,
            [payload.orderId],
          );
          for (const item of orderItems) {
            await manager.query(
              `INSERT INTO "logistics"."shipment_items" (
                 "id", "shipment_id", "order_item_id", "sku_id", "sku_code", "quantity", "created_at"
               ) VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, now())`,
              [shipmentId, item.id, item.sku_id, item.sku_code, item.quantity],
            );
          }

          // Evento inicial
          await manager.query(
            `INSERT INTO "logistics"."tracking_events" (
               "id", "shipment_id", "event_id", "status", "location", "description", "timestamp", "created_at"
             ) VALUES (gen_random_uuid(), $1, $2, 'GUIDE_PENDING', $3, $4, now(), now())`,
            [
              shipmentId,
              `EVT-INIT-${shipmentId}`,
              originLocationId,
              isPickup
                ? `Orden confirmada y lista para recogida en ${originLocationId}.`
                : `Orden certificada fiscalmente. Despacho asignado a ${originLocationId}. Emitiendo guía LogiExpress.`,
            ],
          );

          if (!isPickup) {
            const dispatchPayload: ShipmentDispatchJobPayload = {
              shipmentId,
              orderId: payload.orderId,
              originLocationId,
              recipientName,
              address,
              phone,
              idempotencyKey: `SHIP-${shipmentId}`,
              correlationId: job.correlationId ?? payload.orderId,
            };

            await manager.query(
              `INSERT INTO "integration"."outbox_jobs" (
                 "job_type", "aggregate_type", "aggregate_id", "payload_version",
                 "payload", "deduplication_key", "correlation_id"
               ) VALUES (
                 'SHIPMENT_DISPATCH', 'SHIPMENT', $1, 1,
                 $2::jsonb, $3, $4
               ) ON CONFLICT ("job_type", "deduplication_key") DO NOTHING`,
              [
                shipmentId,
                JSON.stringify(dispatchPayload),
                `shipment-dispatch:${shipmentId}`,
                job.correlationId ?? payload.orderId,
              ],
            );
          } else {
            const pickupCode = `PICKUP-${payload.orderId.substring(0, 8).toUpperCase()}`;
            await manager.query(
              `UPDATE "logistics"."shipments"
                  SET "tracking_number" = $1, "status" = 'PREPARING', "updated_at" = now()
                WHERE "id" = $2`,
              [pickupCode, shipmentId],
            );
            return {
              shipmentId,
              reservationId: (del?.reservation_id as string | null) ?? null,
            };
          }
        }
      });

      // El job Outbox conserva el reintento si falla la salida de inventario.
      if (pickupToFulfill) {
        await this.fulfillPickupInventory(
          pickupToFulfill.shipmentId,
          payload.orderId,
          pickupToFulfill.reservationId,
          job.correlationId ?? payload.idempotencyKey ?? payload.orderId,
        );
      }
    } else if (result.status === 'REJECTED') {
      this.logger.warn(`Factura ${payload.invoiceId} RECHAZADA: ${result.reason}`);

      await this.dataSource.query(
        `UPDATE "billing"."invoices"
            SET "status" = 'REJECTED',
                "rejection_reason" = $1,
                "raw_response" = $2,
                "updated_at" = now()
          WHERE "id" = $3`,
        [result.reason, JSON.stringify(result), payload.invoiceId],
      );
    } else {
      this.logger.warn(
        `Factura ${payload.invoiceId} demorada/timeout. Se reintentará con backoff vía Outbox.`,
      );
      throw new OutboxJobError('PROVIDER_TIMEOUT');
    }
  }

  private async fulfillPickupInventory(
    shipmentId: string,
    orderId: string,
    reservationId: string | null,
    correlationId: string,
  ): Promise<void> {
    if (!reservationId) {
      await this.recordPickupFulfillment(shipmentId, {
        status: 'FAILED',
        error: 'La orden de recogida no tiene una reserva asociada.',
      });
      throw new OutboxJobError('HANDLER_ERROR');
    }

    try {
      const result = await this.inventoryFulfillment.fulfill(
        reservationId,
        { correlationId },
        { systemActor: 'worker:invoice-generation' },
      );
      await this.recordPickupFulfillment(shipmentId, {
        status: result.alreadyFulfilled ? 'ALREADY_FULFILLED' : 'FULFILLED',
        reservationId,
        movementIds: result.items.map((item) => item.movementId),
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Error desconocido al despachar recogida';
      this.logger.error(
        `Falló la salida de inventario de la reserva ${reservationId} para shipment ${shipmentId}: ${message}`,
      );
      try {
        await this.recordPickupFulfillment(shipmentId, {
          status: 'FAILED',
          reservationId,
          error: message,
        });
      } catch (metadataError: unknown) {
        this.logger.error(
          `No se pudo registrar el resultado del fulfillment para shipment ${shipmentId}: ${metadataError instanceof Error ? metadataError.message : 'Error desconocido'}`,
        );
      }

      if (err instanceof OutboxJobError) throw err;
      throw new OutboxJobError('HANDLER_ERROR');
    }
  }

  private async recordPickupFulfillment(
    shipmentId: string,
    outcome: Record<string, unknown>,
  ): Promise<void> {
    await this.dataSource.query(
      `UPDATE "logistics"."shipments"
          SET "metadata" = jsonb_set(COALESCE("metadata", '{}'), '{inventoryFulfillment}', $1::jsonb),
              "updated_at" = now()
        WHERE "id" = $2`,
      [JSON.stringify({ ...outcome, at: new Date().toISOString() }), shipmentId],
    );
  }

  private parsePayload(job: OutboxJobMessage): InvoiceGenerationJobPayload {
    const raw = job.payload;
    if (job.payloadVersion !== 1) {
      throw new OutboxJobError('UNSUPPORTED_PAYLOAD_VERSION');
    }
    if (!raw || typeof raw !== 'object') {
      throw new OutboxJobError('INVALID_JOB_PAYLOAD');
    }
    if (
      job.jobType !== this.jobType ||
      job.aggregateType !== 'INVOICE' ||
      Object.keys(raw).length !== 8 ||
      !isUuid(raw.invoiceId) ||
      raw.invoiceId !== job.aggregateId ||
      !isUuid(raw.orderId) ||
      !isUuid(raw.customerId) ||
      !isNonEmptyString(raw.taxId) ||
      !isNonEmptyString(raw.customerName) ||
      !isNonEmptyString(raw.totalAmount) ||
      !isNonEmptyString(raw.currency) ||
      !isNonEmptyString(raw.idempotencyKey)
    ) {
      throw new OutboxJobError('INVALID_JOB_PAYLOAD');
    }

    return {
      invoiceId: raw.invoiceId,
      orderId: raw.orderId,
      customerId: raw.customerId,
      taxId: raw.taxId,
      customerName: raw.customerName,
      totalAmount: raw.totalAmount,
      currency: raw.currency,
      idempotencyKey: raw.idempotencyKey,
    };
  }

  private buildDemoDteXml(payload: InvoiceGenerationJobPayload, items: any[]): string {
    const itemsXml = (items || [])
      .map(
        (it, idx) => `
    <Item Linea="${idx + 1}">
      <SKU>${it.sku}</SKU>
      <Descripcion>${it.product_name}</Descripcion>
      <Cantidad>${it.quantity}</Cantidad>
      <PrecioUnitario>${it.unit_price_amount}</PrecioUnitario>
      <Subtotal>${it.subtotal_amount}</Subtotal>
    </Item>`,
      )
      .join('');

    return `<?xml version="1.0" encoding="UTF-8"?>
<DTE Version="0.1">
  <DatosEmision>
    <Emisor NIT="99887766" Nombre="SGO-LOGIC S.A."/>
    <Receptor NIT="${payload.taxId}" Nombre="${payload.customerName}"/>
    <Totales Moneda="${payload.currency}" GranTotal="${payload.totalAmount}"/>
  </DatosEmision>
  <Items>${itemsXml}
  </Items>
</DTE>`;
  }
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isUuid(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    )
  );
}
