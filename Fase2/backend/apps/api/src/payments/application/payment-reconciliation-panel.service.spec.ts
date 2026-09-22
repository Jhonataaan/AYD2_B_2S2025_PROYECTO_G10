import { NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthUserContext } from '@sgo/contracts';
import {
  ReconciliationPaymentNotFoundError,
  type PaymentReconciliationService,
  type PaymentReconciliationStore,
} from '@sgo/payments';
import { PaymentReconciliationPanelService } from './payment-reconciliation-panel.service.js';

const finance: AuthUserContext = {
  id: '00000000-0000-4000-8000-0000000000f1',
  email: 'finanzas@example.com',
  fullName: 'Finanzas',
  roles: ['FINANCE'],
  channel: 'WEB',
};

describe('PaymentReconciliationPanelService', () => {
  let store: {
    summarize: ReturnType<typeof vi.fn>;
    listUnresolved: ReturnType<typeof vi.fn>;
    listHistory: ReturnType<typeof vi.fn>;
  };
  let reconciliation: {
    pendingStaleSeconds: number;
    reconcile: ReturnType<typeof vi.fn>;
  };
  let service: PaymentReconciliationPanelService;

  beforeEach(() => {
    store = {
      summarize: vi.fn().mockResolvedValue({
        unknown: 2,
        pendingStale: 1,
        needsAttention: 1,
        resolvedLast24h: 5,
        oldestUnresolvedSeconds: 300,
      }),
      listUnresolved: vi.fn().mockResolvedValue([{ paymentId: 'p-1' }]),
      listHistory: vi.fn().mockResolvedValue([{ id: 'h-1' }]),
    };
    reconciliation = {
      pendingStaleSeconds: 120,
      reconcile: vi
        .fn()
        .mockResolvedValue({ outcome: 'APPROVED', status: 'APPROVED', errorCode: null }),
    };
    service = new PaymentReconciliationPanelService(
      store as unknown as PaymentReconciliationStore,
      reconciliation as unknown as PaymentReconciliationService,
    );
  });

  it('arma el panel con resumen, cobros pendientes e historial', async () => {
    const overview = await service.getOverview();

    expect(overview.summary.unknown).toBe(2);
    expect(overview.items).toEqual([{ paymentId: 'p-1' }]);
    expect(overview.history).toEqual([{ id: 'h-1' }]);
    expect(Number.isNaN(Date.parse(overview.generatedAt))).toBe(false);
    expect(store.summarize).toHaveBeenCalledWith(120);
    expect(store.listUnresolved).toHaveBeenCalledWith(120, 100);
    expect(store.listHistory).toHaveBeenCalledWith(20);
  });

  it('la conciliación manual registra al usuario de Finanzas y devuelve el resultado', async () => {
    const result = await service.reconcileNow('p-1', finance, {
      actorId: finance.id,
      correlationId: 'corr-1',
    });

    expect(result).toEqual({
      paymentId: 'p-1',
      outcome: 'APPROVED',
      status: 'APPROVED',
      errorCode: null,
    });
    expect(reconciliation.reconcile).toHaveBeenCalledWith('p-1', {
      trigger: 'MANUAL',
      actorId: finance.id,
      correlationId: 'corr-1',
    });
  });

  it('responde 404 si el pago no existe', async () => {
    reconciliation.reconcile.mockRejectedValue(
      new ReconciliationPaymentNotFoundError(),
    );

    await expect(
      service.reconcileNow('p-1', finance, { correlationId: 'corr-1' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('propaga los demás errores sin ocultarlos', async () => {
    reconciliation.reconcile.mockRejectedValue(new Error('db caída'));

    await expect(
      service.reconcileNow('p-1', finance, { correlationId: 'corr-1' }),
    ).rejects.toThrow('db caída');
  });
});
