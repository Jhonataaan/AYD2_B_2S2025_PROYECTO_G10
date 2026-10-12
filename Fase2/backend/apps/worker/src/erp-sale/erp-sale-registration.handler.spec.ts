import { describe, expect, it, vi } from 'vitest';
import type { OutboxJobMessage } from '@sgo/outbox';
import type { ErpSaleHttpAdapter } from './erp-sale-http.adapter.js';
import { ErpSaleRegistrationHandler } from './erp-sale-registration.handler.js';

const validJob: OutboxJobMessage = {
  id: 'job-1',
  jobType: 'erp.customer-sale-registration.v1',
  aggregateType: 'ORDER',
  aggregateId: 'order-1',
  payloadVersion: 1,
  payload: {
    orderId: 'order-1',
    customerId: 'customer-1',
    amountMinor: 25000,
    currency: 'GTQ',
    occurredAt: '2026-10-11T12:00:00.000Z',
  },
  deduplicationKey: 'erp-sale-registration:order-1',
  correlationId: 'correlation-1',
  attemptCount: 1,
  attemptsInCycle: 1,
};

describe('ErpSaleRegistrationHandler', () => {
  it('entrega la venta para el identificador canónico sin perder el contexto', async () => {
    const registerSale = vi.fn().mockResolvedValue({
      kind: 'ACKED',
      duplicate: false,
    });
    const handler = new ErpSaleRegistrationHandler({
      registerSale,
    } as unknown as ErpSaleHttpAdapter);
    const signal = new AbortController().signal;

    await handler.handle(validJob, { signal });

    expect(registerSale).toHaveBeenCalledOnce();
    expect(registerSale).toHaveBeenCalledWith(
      'customer-1',
      {
        orderId: 'order-1',
        amountMinor: 25000,
        currency: 'GTQ',
        occurredAt: '2026-10-11T12:00:00.000Z',
      },
      signal,
    );
  });

  it('solicita reintento cuando ERP no está disponible', async () => {
    const handler = new ErpSaleRegistrationHandler({
      registerSale: vi.fn().mockResolvedValue({ kind: 'UNAVAILABLE' }),
    } as unknown as ErpSaleHttpAdapter);

    await expect(
      handler.handle(validJob, { signal: new AbortController().signal }),
    ).rejects.toMatchObject({
      code: 'PROVIDER_UNAVAILABLE',
    });
  });

  it('rechaza un payload incompatible antes de llamar al ERP', async () => {
    const registerSale = vi.fn();
    const handler = new ErpSaleRegistrationHandler({
      registerSale,
    } as unknown as ErpSaleHttpAdapter);

    await expect(
      handler.handle(
        {
          ...validJob,
          payload: { ...validJob.payload, amountMinor: -1 },
        },
        { signal: new AbortController().signal },
      ),
    ).rejects.toMatchObject({
      code: 'INVALID_JOB_PAYLOAD',
    });
    expect(registerSale).not.toHaveBeenCalled();
  });
});
