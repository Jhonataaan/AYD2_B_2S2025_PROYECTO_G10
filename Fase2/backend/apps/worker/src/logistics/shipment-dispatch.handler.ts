import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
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

    // 1. Invocar al proveedor logístico LogiExpress
    try {
      const result = await this.logiexpressAdapter.createShipment(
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

      if (result.status === 'CREATED') {
        this.logger.log(
          `Guía emitida exitosamente: ${result.trackingCode} (ExtId: ${result.externalShipmentId}) para shipment ${payload.shipmentId}`,
        );

        await this.dataSource.transaction(async (manager) => {
          // Actualizar shipment: GUIDE_PENDING -> PREPARING
          await manager.query(
            `UPDATE "logistics"."shipments"
                SET "status" = 'PREPARING',
                    "tracking_number" = $1,
                    "external_shipment_id" = $2,
                    "updated_at" = now()
              WHERE "id" = $3`,
            [result.trackingCode, result.externalShipmentId, payload.shipmentId],
          );

          // Registrar evento en tracking_events
          await manager.query(
            `INSERT INTO "logistics"."tracking_events" (
               "id", "shipment_id", "event_id", "status", "location", "description",
               "timestamp", "raw_payload", "created_at"
             ) VALUES (gen_random_uuid(), $1, $2, 'PREPARING', $3, $4, now(), $5, now())`,
            [
              payload.shipmentId,
              `EVT-GUIDE-${result.externalShipmentId}`,
              payload.originLocationId,
              `Guía emitida con LogiExpress (${result.trackingCode}). Paquete en preparación.`,
              JSON.stringify(result),
            ],
          );
        });

        // Salida física del inventario (OUTBOUND) al emitirse la guía. Nunca lanza.
        await this.fulfillDispatchedInventory(payload);
      } else if (result.status === 'REJECTED') {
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

          await manager.query(
            `INSERT INTO "logistics"."tracking_events" (
               "id", "shipment_id", "event_id", "status", "location", "description",
               "timestamp", "raw_payload", "created_at"
             ) VALUES (gen_random_uuid(), $1, $2, 'INCIDENT', $3, $4, now(), $5, now())`,
            [
              payload.shipmentId,
              `EVT-REJECT-${payload.shipmentId}`,
              payload.originLocationId,
              `Rechazado por el transportista: ${result.reason || 'Sin cobertura o datos incorrectos'}`,
              JSON.stringify(result),
            ],
          );
        });
      }
    } catch (err: unknown) {
      this.logger.warn(
        `Error o timeout comunicando con LogiExpress para shipment ${payload.shipmentId}: ${(err as Error)?.message}`,
      );

      // Guardar el error en metadata para visibilidad del operador en la UI
      await this.dataSource.query(
        `UPDATE "logistics"."shipments"
            SET "metadata" = jsonb_set(COALESCE("metadata", '{}'), '{lastDispatchError}', to_jsonb($1::text)),
                "updated_at" = now()
          WHERE "id" = $2`,
        [(err as Error)?.message || 'Timeout / error de comunicación', payload.shipmentId],
      );

      // Relanzar OutboxJobError para reintentar con backoff exponencial
      throw new OutboxJobError('PROVIDER_TIMEOUT');
    }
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
