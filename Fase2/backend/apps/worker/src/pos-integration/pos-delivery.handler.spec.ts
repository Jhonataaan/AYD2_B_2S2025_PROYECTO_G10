import { describe, expect, it, vi } from 'vitest';
import {
  POS_INVENTORY_EVENT_JOB_TYPE,
  type PosInventoryEventJobPayload,
} from '@sgo/contracts';
import { OutboxJobError, type OutboxJobMessage } from '@sgo/outbox';
import type {
  PosDeliveryHttpAdapter,
  PosDeliveryStore,
} from '@sgo/pos-integration';
import { PosDeliveryHandler } from './pos-delivery.handler.js';

const payload: PosInventoryEventJobPayload = {
  eventId: '00000000-0000-4000-8000-000000000001',
  storeId: 'STORE-07',
  skuCode: 'SKU-1',
  movementType: 'INBOUND',
  quantity: 5,
  movementId: '00000000-0000-4000-8000-000000000001',
};

const job: OutboxJobMessage = {
  id: '00000000-0000-4000-8000-000000000002',
  jobType: POS_INVENTORY_EVENT_JOB_TYPE,
  aggregateType: 'POS_DELIVERY',
  aggregateId: '00000000-0000-4000-8000-000000000003',
  payloadVersion: 1,
  payload: { ...payload },
  deduplicationKey: 'pos-delivery:1',
  correlationId: 'correlation-1',
  attemptCount: 1,
  attemptsInCycle: 1,
};

const CONTEXT = { signal: new AbortController().signal };

function makeHandler() {
  const adapter = { deliverEvent: vi.fn() } as unknown as PosDeliveryHttpAdapter;
  const store = { markAcked: vi.fn().mockResolvedValue(undefined) } as unknown as PosDeliveryStore;
  const handler = new PosDeliveryHandler(adapter, store);
  return { adapter, store, handler };
}

describe('PosDeliveryHandler', () => {
  it('marca la entrega como ACK cuando el simulador confirma', async () => {
    const { adapter, store, handler } = makeHandler();
    vi.mocked(adapter.deliverEvent).mockResolvedValue({
      kind: 'ACKED',
      ack: true,
      duplicate: false,
      receivedAt: new Date().toISOString(),
    });

    await handler.handle(job, CONTEXT);

    expect(adapter.deliverEvent).toHaveBeenCalledWith(
      expect.objectContaining({ storeId: 'STORE-07', eventId: payload.eventId }),
    );
    expect(store.markAcked).toHaveBeenCalledWith(payload.eventId, 'STORE-07');
  });

  it('reintenta con PROVIDER_TIMEOUT si el simulador no responde a tiempo', async () => {
    const { adapter, store, handler } = makeHandler();
    vi.mocked(adapter.deliverEvent).mockResolvedValue({
      kind: 'PROVIDER_TIMEOUT',
      reason: 'Tiempo de espera agotado',
    });

    await expect(handler.handle(job, CONTEXT)).rejects.toEqual(
      new OutboxJobError('PROVIDER_TIMEOUT'),
    );
    expect(store.markAcked).not.toHaveBeenCalled();
  });

  it('reintenta con PROVIDER_UNAVAILABLE si la tienda está caída (OFFLINE/HTTP_500)', async () => {
    const { adapter, handler } = makeHandler();
    vi.mocked(adapter.deliverEvent).mockResolvedValue({
      kind: 'PROVIDER_UNAVAILABLE',
      reason: 'Tienda fuera de línea',
    });

    await expect(handler.handle(job, CONTEXT)).rejects.toEqual(
      new OutboxJobError('PROVIDER_UNAVAILABLE'),
    );
  });

  it('rechaza payloads con campos no permitidos sin llamar al adaptador', async () => {
    const { adapter, handler } = makeHandler();

    await expect(
      handler.handle(
        { ...job, payload: { ...payload, secret: 'value' } },
        CONTEXT,
      ),
    ).rejects.toMatchObject({ code: 'INVALID_JOB_PAYLOAD' });
    expect(adapter.deliverEvent).not.toHaveBeenCalled();
  });

  it('rechaza si eventId y movementId no coinciden', async () => {
    const { adapter, handler } = makeHandler();

    await expect(
      handler.handle(
        {
          ...job,
          payload: { ...payload, movementId: '00000000-0000-4000-8000-000000000099' },
        },
        CONTEXT,
      ),
    ).rejects.toMatchObject({ code: 'INVALID_JOB_PAYLOAD' });
    expect(adapter.deliverEvent).not.toHaveBeenCalled();
  });

  it('rechaza versiones de payload no soportadas', async () => {
    const { adapter, handler } = makeHandler();

    await expect(
      handler.handle({ ...job, payloadVersion: 2 }, CONTEXT),
    ).rejects.toMatchObject({ code: 'UNSUPPORTED_PAYLOAD_VERSION' });
    expect(adapter.deliverEvent).not.toHaveBeenCalled();
  });
});
