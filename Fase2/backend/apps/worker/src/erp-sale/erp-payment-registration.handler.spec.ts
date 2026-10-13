import { describe, expect, it, vi } from 'vitest';
import type { OutboxJobMessage } from '@sgo/outbox';
import type { ErpSaleHttpAdapter } from './erp-sale-http.adapter.js';
import { ErpPaymentRegistrationHandler } from './erp-payment-registration.handler.js';

const job: OutboxJobMessage = {
  id: 'job-payment-1',
  jobType: 'erp.customer-payment-registration.v1',
  aggregateType: 'ORDER',
  aggregateId: 'order-1',
  payloadVersion: 1,
  payload: { orderId: 'order-1', customerId: 'customer-1', paidAt: '2026-10-11T12:05:00.000Z' },
  deduplicationKey: 'erp-payment-registration:order-1',
  correlationId: 'correlation-1',
  attemptCount: 1,
  attemptsInCycle: 1,
};

describe('ErpPaymentRegistrationHandler', () => {
  it('entrega el pago confirmado al ERP', async () => {
    const registerPayment = vi.fn().mockResolvedValue({ kind: 'ACKED', duplicate: false });
    const handler = new ErpPaymentRegistrationHandler({ registerPayment } as unknown as ErpSaleHttpAdapter);
    const signal = new AbortController().signal;

    await handler.handle(job, { signal });

    expect(registerPayment).toHaveBeenCalledWith(
      'customer-1',
      { orderId: 'order-1', paidAt: '2026-10-11T12:05:00.000Z' },
      signal,
    );
  });

  it('reintenta cuando ERP aún no recibió la venta', async () => {
    const handler = new ErpPaymentRegistrationHandler({
      registerPayment: vi.fn().mockResolvedValue({ kind: 'UNAVAILABLE' }),
    } as unknown as ErpSaleHttpAdapter);

    await expect(handler.handle(job, { signal: new AbortController().signal }))
      .rejects.toMatchObject({ code: 'PROVIDER_UNAVAILABLE' });
  });

  it('rechaza datos que no corresponden a la orden', async () => {
    const registerPayment = vi.fn();
    const handler = new ErpPaymentRegistrationHandler({ registerPayment } as unknown as ErpSaleHttpAdapter);

    await expect(handler.handle(
      { ...job, payload: { ...job.payload, orderId: 'otra-orden' } },
      { signal: new AbortController().signal },
    )).rejects.toMatchObject({ code: 'INVALID_JOB_PAYLOAD' });
    expect(registerPayment).not.toHaveBeenCalled();
  });
});
