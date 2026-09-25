import { describe, expect, it, vi } from 'vitest';
import { OutboxJobError, type OutboxJobMessage } from '@sgo/outbox';
import type { NotificationDeliveryService } from './notification-delivery.service.js';
import { PaymentStatusNotificationHandler } from './payment-status-notification.handler.js';

const payload = {
  paymentId: '00000000-0000-4000-8000-000000000001',
  orderId: '00000000-0000-4000-8000-000000000002',
  userId: '00000000-0000-4000-8000-000000000003',
  previousStatus: 'PENDING',
  newStatus: 'UNKNOWN',
};

function makeJob(
  overrides: Partial<OutboxJobMessage> = {},
): OutboxJobMessage {
  return {
    id: '00000000-0000-4000-8000-000000000004',
    jobType: 'notifications.payment-status.v1',
    aggregateType: 'PAYMENT',
    aggregateId: payload.paymentId,
    payloadVersion: 1,
    payload,
    deduplicationKey: 'payment-status:payment-1:UNKNOWN',
    correlationId: 'correlation-1',
    attemptCount: 1,
    attemptsInCycle: 1,
    ...overrides,
  };
}

describe('PaymentStatusNotificationHandler', () => {
  it('publica al cliente el pago que quedó en verificación', async () => {
    const deliver = vi.fn().mockResolvedValue(undefined);
    const handler = new PaymentStatusNotificationHandler({
      deliver,
    } as unknown as NotificationDeliveryService);
    const job = makeJob();
    const signal = new AbortController().signal;

    await handler.handle(job, { signal });

    expect(deliver).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: payload.userId,
        orderId: payload.orderId,
        eventType: 'PAYMENT_STATUS_UNKNOWN',
        template: 'payment-status-updated-v1',
        variables: expect.objectContaining({
          newStatus: 'UNKNOWN',
          message: expect.stringContaining('no vuelvas a pagar'),
        }),
        job,
        signal,
      }),
    );
  });

  it('explica al cliente que el pago fue rechazado', async () => {
    const deliver = vi.fn().mockResolvedValue(undefined);
    const handler = new PaymentStatusNotificationHandler({
      deliver,
    } as unknown as NotificationDeliveryService);
    const job = makeJob({
      payload: { ...payload, previousStatus: 'UNKNOWN', newStatus: 'REJECTED' },
    });

    await handler.handle(job, { signal: new AbortController().signal });

    expect(deliver).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'PAYMENT_REJECTED',
        variables: expect.objectContaining({
          newStatus: 'REJECTED',
          message: expect.stringContaining('fue rechazado'),
        }),
      }),
    );
  });

  it('rechaza payloads con campos no permitidos', async () => {
    const deliver = vi.fn();
    const handler = new PaymentStatusNotificationHandler({
      deliver,
    } as unknown as NotificationDeliveryService);

    await expect(
      handler.handle(
        makeJob({ payload: { ...payload, paymentToken: 'secreto' } }),
        { signal: new AbortController().signal },
      ),
    ).rejects.toBeInstanceOf(OutboxJobError);
    expect(deliver).not.toHaveBeenCalled();
  });
});
