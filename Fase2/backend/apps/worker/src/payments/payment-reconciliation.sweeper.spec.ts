import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import type {
  PaymentReconciliationService,
  PaymentReconciliationStore,
} from '@sgo/payments';
import { PaymentReconciliationSweeper } from './payment-reconciliation.sweeper.js';

describe('PaymentReconciliationSweeper', () => {
  let store: {
    findUnresolvedWithoutJob: ReturnType<typeof vi.fn>;
    ensureReconciliationJob: ReturnType<typeof vi.fn>;
  };
  let sweeper: PaymentReconciliationSweeper;

  beforeEach(() => {
    store = {
      findUnresolvedWithoutJob: vi.fn().mockResolvedValue([
        { paymentId: 'p-1', orderId: 'o-1' },
        { paymentId: 'p-2', orderId: 'o-2' },
      ]),
      ensureReconciliationJob: vi.fn().mockResolvedValue(undefined),
    };
    const config = {
      get: (key: string, fallback: unknown) =>
        key === 'PAYMENT_RECONCILIATION_SWEEP_BATCH_SIZE' ? 7 : fallback,
    };
    sweeper = new PaymentReconciliationSweeper(
      store as unknown as PaymentReconciliationStore,
      { pendingStaleSeconds: 120 } as PaymentReconciliationService,
      config as unknown as ConfigService,
    );
  });

  it('encola la conciliación de cada cobro sin trabajo', async () => {
    const enqueued = await sweeper.sweep();

    expect(enqueued).toBe(2);
    expect(store.findUnresolvedWithoutJob).toHaveBeenCalledWith(120, 7);
    expect(store.ensureReconciliationJob).toHaveBeenCalledWith(
      { paymentId: 'p-1', orderId: 'o-1' },
      expect.any(String),
    );
    expect(store.ensureReconciliationJob).toHaveBeenCalledTimes(2);
  });

  it('un fallo al encolar un cobro no detiene los demás', async () => {
    store.ensureReconciliationJob.mockRejectedValueOnce(new Error('db'));

    const enqueued = await sweeper.sweep();

    expect(enqueued).toBe(1);
    expect(store.ensureReconciliationJob).toHaveBeenCalledTimes(2);
  });

  it('si la consulta falla, la pasada termina sin lanzar', async () => {
    store.findUnresolvedWithoutJob.mockRejectedValue(new Error('db'));

    await expect(sweeper.sweep()).resolves.toBe(0);
  });

  it('no solapa pasadas concurrentes', async () => {
    let release: () => void = () => undefined;
    store.findUnresolvedWithoutJob.mockReturnValue(
      new Promise((resolve) => {
        release = () => resolve([]);
      }),
    );

    const first = sweeper.sweep();
    const second = await sweeper.sweep();
    release();
    await first;

    expect(second).toBe(0);
    expect(store.findUnresolvedWithoutJob).toHaveBeenCalledTimes(1);
  });
});
