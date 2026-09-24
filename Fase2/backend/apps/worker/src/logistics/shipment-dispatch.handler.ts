import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, type EntityManager } from 'typeorm';
import {
  INVENTORY_FULFILLMENT_PORT,
  SHIPMENT_DISPATCH_JOB_TYPE,
  type InventoryFulfillmentPort,
  type ShipmentDispatchJobPayload,
} from '@sgo/contracts';
import {
  OutboxJobError,
  type OutboxJobHandler,
  type OutboxJobMessage,
} from '@sgo/outbox';
import { LogiExpressHttpAdapter } from '../../../../apps/api/src/logistics/infrastructure/adapters/logiexpress-http.adapter.js';

@Injectable()
export class ShipmentDispatchHandler implements OutboxJobHandler {
  readonly jobType = SHIPMENT_DISPATCH_JOB_TYPE;
  private readonly logger = new Logger(ShipmentDispatchHandler.name);
  private readonly logiexpressAdapter: LogiExpressHttpAdapter;

  constructor(
    private readonly dataSource: DataSource,
    configService: ConfigService,
    @Inject(INVENTORY_FULFILLMENT_PORT)
    private readonly inventoryFulfillment?: InventoryFulfillmentPort,
  ) {
    this.logiexpressAdapter = new LogiExpressHttpAdapter(configService);
  }

  async handle(
    job: OutboxJobMessage,
    _context: { signal: AbortSignal },
  ): Promise<void> {
    const payload = this.parsePayload(job);
    this.logger.log(
      `Procesando emisión de guía LogiExpress para shipment ${payload.shipmentId} (Orden ${payload.orderId})`,
    );

    // 1. Invocar al proveedor logístico LogiExpress.
    let result: Awaited<
      ReturnType<LogiExpressHttpAdapter['createShipment']>
    >;
    try {
      result = await this.logiexpressAdapter.createShipment(
        {
          orderId: payload.orderId,
          originLocationId: payload.originLocationId,
          recipientName: payload.recipientName,
          address: payload.address,
          phone: payload.phone,
        },
        {
          correlationId: job.correlationId ?? payload.correlationId ?? payload.orderId,
          idempotencyKey: payload.idempotencyKey,
        },
      );
    } catch (err: unknown) {
      await this.recordProviderFailure(payload.shipmentId, err);
      throw new OutboxJobError('PROVIDER_TIMEOUT');
    }

    if (result.status === 'CREATED') {
      this.logger.log(
        `Guía emitida exitosamente: ${result.trackingCode} (ExtId: ${result.externalShipmentId}) para shipment ${payload.shipmentId}`,
      );

      await this.dataSource.transaction(async (manager) => {
        // Actualizar shipment: GUIDE_PENDING -> PREPARING.
        await manager.query(
          `UPDATE "logistics"."shipments"
              SET "status" = 'PREPARING',
                  "tracking_number" = $1,
                  "external_shipment_id" = $2,
                  "updated_at" = now()
            WHERE "id" = $3`,
          [result.trackingCode, result.externalShipmentId, payload.shipmentId],
        );

        await this.insertTrackingEventIdempotently(manager, {
          shipmentId: payload.shipmentId,
          eventId: `EVT-GUIDE-${result.externalShipmentId}`,
          status: 'PREPARING',
          location: payload.originLocationId,
          description: `Guía emitida con LogiExpress (${result.trackingCode}). Paquete en preparación.`,
          rawPayload: result,
        });
      });

      // Salida física del inventario (OUTBOUND) al emitirse la guía. Nunca lanza.
      await this.fulfillDispatchedInventory(payload);
      return;
    }

    if (result.status === 'REJECTED') {
      this.logger.warn(
        `LogiExpress rechazó emisión de guía para orden ${payload.orderId}: ${result.reason}`,
      );

      await this.dataSource.transaction(async (manager) => {
        await manager.query(
          `UPDATE "logistics"."shipments"
              SET "status" = 'INCIDENT',
                  "metadata" = jsonb_set(COALESCE("metadata", '{}'), '{rejectionReason}', to_jsonb($1::text)),
                  "updated_at" = now()
            WHERE "id" = $2`,
          [result.reason || 'Rechazado por LogiExpress', payload.shipmentId],
        );

        await this.insertTrackingEventIdempotently(manager, {
          shipmentId: payload.shipmentId,
          eventId: `EVT-REJECT-${payload.shipmentId}`,
          status: 'INCIDENT',
          location: payload.originLocationId,
          description: `Rechazado por el transportista: ${result.reason || 'Sin cobertura o datos incorrectos'}`,
          rawPayload: result,
        });
      });
    }
  }

  private async recordProviderFailure(
    shipmentId: string,
    error: unknown,
  ): Promise<void> {
    const message =
      error instanceof Error ? error.message : 'Timeout / error de comunicación';
    this.logger.warn(
      `Error o timeout comunicando con LogiExpress para shipment ${shipmentId}: ${message}`,
    );

    try {
      await this.dataSource.query(
        `UPDATE "logistics"."shipments"
            SET "metadata" = jsonb_set(COALESCE("metadata", '{}'), '{lastDispatchError}', to_jsonb($1::text)),
                "updated_at" = now()
          WHERE "id" = $2`,
        [message, shipmentId],
      );
    } catch (metadataError: unknown) {
      this.logger.error(
        `No se pudo guardar el error de LogiExpress para shipment ${shipmentId}: ${metadataError instanceof Error ? metadataError.message : 'Error desconocido'}`,
      );
    }
  }

  private async insertTrackingEventIdempotently(
    manager: EntityManager,
    event: {
      shipmentId: string;
      eventId: string;
      status: string;
      location: string;
      description: string;
      rawPayload: unknown;
    },
  ): Promise<void> {
    const insertedRows = (await manager.query(
      `INSERT INTO "logistics"."tracking_events" (
         "id", "shipment_id", "event_id", "status", "location", "description",
         "timestamp", "raw_payload", "created_at"
       ) VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, now(), $6, now())
       ON CONFLICT ("event_id") DO NOTHING
       RETURNING "id"`,
      [
        event.shipmentId,
        event.eventId,
        event.status,
        event.location,
        event.description,
        JSON.stringify(event.rawPayload),
      ],
    )) as Array<{ id: string }>;

    if (insertedRows.length > 0) return;

    const existingRows = (await manager.query(
      `SELECT "shipment_id", "status", "location", "description"
         FROM "logistics"."tracking_events"
        WHERE "event_id" = $1
        FOR UPDATE`,
      [event.eventId],
    )) as Array<{
      shipment_id: string;
      status: string;
      location: string | null;
      description: string;
    }>;
    const existing = existingRows[0];

    if (
      !existing ||
      existing.shipment_id !== event.shipmentId ||
      existing.status !== event.status ||
      existing.location !== event.location ||
      existing.description !== event.description
    ) {
      throw new OutboxJobError('HANDLER_ERROR');
    }

    this.logger.log(
      `Evento de tracking ${event.eventId} ya estaba guardado con los mismos datos; se continúa el reintento idempotente.`,
    );
  }

  /**
   * Descuenta physical/reserved de la reserva de la orden despachada vía
   * InventoryFulfillmentPort (en proceso, misma BD). Idempotente: si el job se
   * reintenta, fulfill() responde alreadyFulfilled sin doble descuento. Un
   * fallo aquí NO revierte ni reintenta el despacho (la guía ya se emitió):
   * queda en logs y en shipments.metadata.inventoryFulfillment, como
   * lastDispatchError, y se puede reprocesar con POST /reservations/:id/fulfill.
   */
  private async fulfillDispatchedInventory(
    payload: ShipmentDispatchJobPayload,
  ): Promise<void> {
    let reservationId: string | null = null;
    let outcome: Record<string, unknown>;
    try {
      const rows: Array<{ reservation_id: string | null }> =
        await this.dataSource.query(
          `SELECT "reservation_id" FROM "orders"."orders" WHERE "id" = $1`,
          [payload.orderId],
        );
      reservationId = rows?.[0]?.reservation_id ?? null;

      if (!this.inventoryFulfillment) {
        throw new Error('InventoryFulfillmentPort no está disponible en el worker.');
      }
      if (!reservationId) {
        this.logger.warn(
          `Orden ${payload.orderId} sin reserva asociada: no se descuenta inventario al despachar shipment ${payload.shipmentId}.`,
        );
        outcome = { status: 'SKIPPED_NO_RESERVATION' };
      } else {
        const result = await this.inventoryFulfillment.fulfill(
          reservationId,
          { correlationId: payload.correlationId ?? payload.orderId },
          { systemActor: 'worker:shipment-dispatch' },
        );
        outcome = {
          status: result.alreadyFulfilled ? 'ALREADY_FULFILLED' : 'FULFILLED',
          reservationId,
          movementIds: result.items.map((item) => item.movementId),
        };
      }
    } catch (err: unknown) {
      this.logger.error(
        `Fallo al descontar inventario (fulfill) de la reserva ${reservationId ?? '(desconocida)'} para shipment ${payload.shipmentId}: ${(err as Error)?.message}`,
      );
      outcome = {
        status: 'FAILED',
        reservationId,
        error: (err as Error)?.message || 'Error desconocido en fulfill()',
      };
    }

    try {
      await this.dataSource.query(
        `UPDATE "logistics"."shipments"
            SET "metadata" = jsonb_set(COALESCE("metadata", '{}'), '{inventoryFulfillment}', $1::jsonb),
                "updated_at" = now()
          WHERE "id" = $2`,
        [JSON.stringify({ ...outcome, at: new Date().toISOString() }), payload.shipmentId],
      );
    } catch (err: unknown) {
      this.logger.error(
        `No se pudo registrar el resultado de fulfill en shipment ${payload.shipmentId}: ${(err as Error)?.message} (resultado: ${JSON.stringify(outcome)})`,
      );
    }
  }

  private parsePayload(job: OutboxJobMessage): ShipmentDispatchJobPayload {
    const raw = job.payload;
    if (!raw || typeof raw !== 'object') {
      throw new OutboxJobError('INVALID_JOB_PAYLOAD');
    }

    const cast = raw as Record<string, unknown>;
    if (
      typeof cast.shipmentId !== 'string' ||
      typeof cast.orderId !== 'string' ||
      typeof cast.originLocationId !== 'string' ||
      typeof cast.recipientName !== 'string' ||
      typeof cast.address !== 'string' ||
      typeof cast.phone !== 'string'
    ) {
      throw new OutboxJobError('INVALID_JOB_PAYLOAD');
    }

    return {
      shipmentId: cast.shipmentId,
      orderId: cast.orderId,
      originLocationId: cast.originLocationId,
      recipientName: cast.recipientName,
      address: cast.address,
      phone: cast.phone,
      idempotencyKey: (cast.idempotencyKey as string) || `SHIP-${cast.shipmentId}`,
      correlationId: (cast.correlationId as string) || (cast.orderId as string),
    };
  }
}
