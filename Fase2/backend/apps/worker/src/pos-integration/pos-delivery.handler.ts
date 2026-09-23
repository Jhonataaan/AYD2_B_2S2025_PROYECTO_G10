import { Injectable, Logger } from '@nestjs/common';
import {
  POS_INVENTORY_EVENT_JOB_TYPE,
  type PosInventoryEventJobPayload,
} from '@sgo/contracts';
import {
  OutboxJobError,
  type OutboxJobHandler,
  type OutboxJobMessage,
} from '@sgo/outbox';
import { PosDeliveryHttpAdapter, PosDeliveryStore } from '@sgo/pos-integration';

/**
 * Entrega un evento de inventario a la tienda dueña del movimiento. El
 * adaptador nunca lanza: siempre devuelve un resultado tipado y es este
 * handler quien decide reintentar (mismo patrón que InvoiceGenerationHandler
 * + SatHttpAdapter). Un job por (movimiento, tienda); el aislamiento entre
 * tiendas lo da el propio Outbox (cada job del lote se procesa en paralelo
 * e independientemente, ver outbox-job-dispatcher.service.ts).
 */
@Injectable()
export class PosDeliveryHandler implements OutboxJobHandler {
  readonly jobType = POS_INVENTORY_EVENT_JOB_TYPE;
  private readonly logger = new Logger(PosDeliveryHandler.name);

  constructor(
    private readonly adapter: PosDeliveryHttpAdapter,
    private readonly store: PosDeliveryStore,
  ) {}

  async handle(
    job: OutboxJobMessage,
    _context: { signal: AbortSignal },
  ): Promise<void> {
    const payload = this.parsePayload(job);

    const outcome = await this.adapter.deliverEvent({
      storeId: payload.storeId,
      eventId: payload.eventId,
      type: 'INVENTORY_MOVEMENT',
      payload: {
        skuCode: payload.skuCode,
        movementType: payload.movementType,
        quantity: payload.quantity,
      },
    });

    switch (outcome.kind) {
      case 'ACKED':
        await this.store.markAcked(payload.eventId, payload.storeId);
        this.logger.log(
          `Evento ${payload.eventId} entregado a ${payload.storeId}` +
            (outcome.duplicate ? ' (ya existía, ack duplicado).' : '.'),
        );
        return;
      case 'PROVIDER_TIMEOUT':
        throw new OutboxJobError('PROVIDER_TIMEOUT');
      case 'PROVIDER_UNAVAILABLE':
        throw new OutboxJobError('PROVIDER_UNAVAILABLE');
      case 'INVALID_REQUEST':
        throw new OutboxJobError('INVALID_JOB_PAYLOAD');
    }
  }

  private parsePayload(job: OutboxJobMessage): PosInventoryEventJobPayload {
    if (job.payloadVersion !== 1) {
      throw new OutboxJobError('UNSUPPORTED_PAYLOAD_VERSION');
    }
    if (job.jobType !== this.jobType || job.aggregateType !== 'POS_DELIVERY') {
      throw new OutboxJobError('INVALID_JOB_PAYLOAD');
    }

    const raw = job.payload;
    if (
      !raw ||
      typeof raw !== 'object' ||
      Object.keys(raw).length !== 6 ||
      !isNonEmptyString(raw.eventId) ||
      !isNonEmptyString(raw.storeId) ||
      !isNonEmptyString(raw.skuCode) ||
      !isMovementType(raw.movementType) ||
      typeof raw.quantity !== 'number' ||
      !Number.isSafeInteger(raw.quantity) ||
      !isNonEmptyString(raw.movementId) ||
      raw.eventId !== raw.movementId
    ) {
      throw new OutboxJobError('INVALID_JOB_PAYLOAD');
    }

    return raw as unknown as PosInventoryEventJobPayload;
  }
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isMovementType(
  value: unknown,
): value is 'INBOUND' | 'OUTBOUND' | 'ADJUSTMENT' {
  return (
    typeof value === 'string' &&
    (value === 'INBOUND' || value === 'OUTBOUND' || value === 'ADJUSTMENT')
  );
}
