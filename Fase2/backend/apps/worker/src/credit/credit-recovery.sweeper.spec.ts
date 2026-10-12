import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import type { CreditApplicationPort } from '@sgo/contracts';
import type { CreditStore } from '@sgo/credit';
import { CreditRecoverySweeper } from './credit-recovery.sweeper.js';

describe('CreditRecoverySweeper', () => {
  let store: { findOrdersAwaitingApplication: ReturnType<typeof vi.fn> };
  let createApplication: ReturnType<typeof vi.fn>;
  let sweeper: CreditRecoverySweeper;

  beforeEach(() => {
    store = {
      findOrdersAwaitingApplication: vi.fn().mockResolvedValue([
        { orderId: 'o-1', customerId: 'c-1', amountMinor: 1000, currency: 'GTQ' },
        { orderId: 'o-2', customerId: 'c-2', amountMinor: 2000, currency: 'GTQ' },
      ]),
    };
    createApplication = vi.fn().mockResolvedValue({});
    const config = {
      get: (key: string, fallback: unknown) =>
        key === 'CREDIT_RECOVERY_BATCH_SIZE' ? 7 : fallback,
    };
    sweeper = new CreditRecoverySweeper(
      store as unknown as CreditStore,
      { createApplication } as unknown as CreditApplicationPort,
      config as unknown as ConfigService,
    );
  });

  it('crea la solicitud de cada pedido huérfano con una llave estable por pedido', async () => {
    const recovered = await sweeper.sweep();

    expect(recovered).toBe(2);
    expect(store.findOrdersAwaitingApplication).toHaveBeenCalledWith(120, 7);
    expect(createApplication).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: 'o-1',
        customerId: 'c-1',
        amount: { amountMinor: 1000, currency: 'GTQ' },
        context: expect.objectContaining({
          idempotencyKey: 'credit-recovery:o-1',
        }),
      }),
    );
  });

  it('un fallo con un pedido no detiene a los demás', async () => {
    createApplication.mockRejectedValueOnce(new Error('db'));

    const recovered = await sweeper.sweep();

    expect(recovered).toBe(1);
    expect(createApplication).toHaveBeenCalledTimes(2);
  });

  it('si la consulta falla, la pasada termina sin lanzar', async () => {
    store.findOrdersAwaitingApplication.mockRejectedValue(new Error('db'));

    await expect(sweeper.sweep()).resolves.toBe(0);
  });

  it('no solapa pasadas concurrentes', async () => {
    let release: () => void = () => undefined;
    store.findOrdersAwaitingApplication.mockReturnValue(
      new Promise((resolve) => {
        release = () => resolve([]);
      }),
    );

    const first = sweeper.sweep();
    const second = await sweeper.sweep();
    release();
    await first;

    expect(second).toBe(0);
    expect(store.findOrdersAwaitingApplication).toHaveBeenCalledTimes(1);
  });
});
