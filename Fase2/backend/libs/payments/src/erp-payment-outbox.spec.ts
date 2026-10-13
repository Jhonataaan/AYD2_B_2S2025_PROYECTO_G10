import { describe, expect, it, vi } from 'vitest';
import type { EntityManager } from 'typeorm';
import type { OutboxService } from '@sgo/outbox';
import { enqueueErpPayment } from './erp-payment-outbox.js';

describe('enqueueErpPayment', () => {
  it('usa la transacción recibida y una llave estable por orden', async () => {
    const query = vi.fn().mockResolvedValue([{ id: 'customer-1' }]);
    const manager = { query } as unknown as EntityManager;
    const enqueue = vi.fn().mockResolvedValue('job-1');
    const outbox = { enqueue } as unknown as OutboxService;
    const input = {
      orderId: 'order-1',
      userId: 'user-1',
      paidAt: '2026-10-11T12:05:00.000Z',
      correlationId: 'corr-1',
    };

    await enqueueErpPayment(outbox, manager, input);

    expect(query).toHaveBeenCalledWith(
      `SELECT "id" FROM "identity"."customers" WHERE "user_id" = $1`,
      ['user-1'],
    );
    expect(enqueue).toHaveBeenCalledOnce();
    expect(enqueue).toHaveBeenCalledWith(manager, {
      jobType: 'erp.customer-payment-registration.v1',
      aggregateType: 'ORDER',
      aggregateId: 'order-1',
      payloadVersion: 1,
      payload: {
        orderId: 'order-1',
        customerId: 'customer-1',
        paidAt: '2026-10-11T12:05:00.000Z',
      },
      deduplicationKey: 'erp-payment-registration:order-1',
      correlationId: 'corr-1',
    });
  });

  it('sin perfil usa el id del usuario, igual que checkout', async () => {
    const manager = { query: vi.fn().mockResolvedValue([]) } as unknown as EntityManager;
    const enqueue = vi.fn().mockResolvedValue('job-1');

    await enqueueErpPayment({ enqueue } as unknown as OutboxService, manager, {
      orderId: 'order-2',
      userId: 'user-2',
      paidAt: '2026-10-11T12:05:00.000Z',
      correlationId: 'corr-2',
    });

    expect(enqueue.mock.calls[0][1].payload.customerId).toBe('user-2');
  });
});
