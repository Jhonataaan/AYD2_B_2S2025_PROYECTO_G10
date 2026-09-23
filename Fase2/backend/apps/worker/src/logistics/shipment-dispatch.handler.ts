import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import {
  SHIPMENT_DISPATCH_JOB_TYPE,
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
