import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CreditPolicyDecision } from '../domain/credit-policy.js';
import type {
  CreditApplicationRecord,
  CreditStore,
} from '../infrastructure/credit.store.js';
import { NOW } from '../../test/credit-test-builders.js';
import {
  CreditApplicationNotFoundError,
  CreditDecisionService,
} from './credit-decision.service.js';
import type { CreditEligibilityService } from './credit-eligibility.service.js';

const PENDING: CreditApplicationRecord = {
  id: 'app-1',
  orderId: 'order-1',
  customerId: 'customer-1',
  amountMinor: 250_000,
  currency: 'GTQ',
  status: 'PENDING_EVALUATION',
  idempotencyKey: 'key-1',
  requestFingerprint: 'fp',
  correlationId: 'corr-1',
  policyVersion: null,
  publicReasonCodes: [],
  createdAt: NOW,
  decidedAt: null,
  dueAt: null,
};

function decision(
  overrides: Partial<CreditPolicyDecision>,
): CreditPolicyDecision {
  return {
    status: 'ELIGIBLE',
    policyVersion: 'v1.0.0',
    evaluatedAt: NOW.toISOString(),
    publicReasonCodes: [],
    checks: [{ rule: 'AMOUNT_WITHIN_LIMIT', passed: true }],
    ...overrides,
  };
}

describe('CreditDecisionService', () => {
  let store: {
    findById: ReturnType<typeof vi.fn>;
    decide: ReturnType<typeof vi.fn>;
  };
  let assess: ReturnType<typeof vi.fn>;
  let service: CreditDecisionService;
  const options = { context: { correlationId: 'corr-1' }, isFinalAttempt: false };

  beforeEach(() => {
    store = {
      findById: vi.fn().mockResolvedValue(PENDING),
      decide: vi.fn().mockResolvedValue({ ...PENDING, status: 'APPROVED' }),
    };
    assess = vi.fn().mockResolvedValue(decision({}));
    service = new CreditDecisionService(
      store as unknown as CreditStore,
      { assess } as unknown as CreditEligibilityService,
      () => NOW,
    );
  });

  it('UNIT-05 aprueba una solicitud elegible con vencimiento exacto a 30 días', async () => {
    const result = await service.evaluate('app-1', options);

    expect(result).toEqual({ outcome: 'APPROVED' });
    const call = store.decide.mock.calls[0][0];
    expect(call).toMatchObject({
      applicationId: 'app-1',
      decision: 'APPROVED',
      policyVersion: 'v1.0.0',
    });
    expect(call.dueAt.toISOString()).toBe('2026-11-10T12:00:00.000Z');
  });

  it('rechaza una solicitud no elegible con su razón pública y sin vencimiento', async () => {
    assess.mockResolvedValue(
      decision({
        status: 'INELIGIBLE',
        publicReasonCodes: ['POLICY_CRITERIA_NOT_MET'],
      }),
    );

    const result = await service.evaluate('app-1', options);

    expect(result).toEqual({ outcome: 'REJECTED' });
    expect(store.decide.mock.calls[0][0]).toMatchObject({
      decision: 'REJECTED',
      publicReasonCodes: ['POLICY_CRITERIA_NOT_MET'],
      dueAt: null,
    });
  });

  it('un ERP no evaluable pide reintento y no registra ninguna decisión', async () => {
    assess.mockResolvedValue(
      decision({
        status: 'INDETERMINATE',
        publicReasonCodes: ['HISTORY_UNAVAILABLE'],
      }),
    );

    const result = await service.evaluate('app-1', options);

    expect(result).toEqual({ outcome: 'RETRY' });
    expect(store.decide).not.toHaveBeenCalled();
  });

  it('en el último intento un ERP no evaluable cierra la solicitud como rechazada con su razón', async () => {
    assess.mockResolvedValue(
      decision({
        status: 'INDETERMINATE',
        publicReasonCodes: ['HISTORY_UNAVAILABLE'],
      }),
    );

    const result = await service.evaluate('app-1', {
      ...options,
      isFinalAttempt: true,
    });

    expect(result).toEqual({ outcome: 'REJECTED' });
    expect(store.decide.mock.calls[0][0].publicReasonCodes).toEqual([
      'HISTORY_UNAVAILABLE',
    ]);
  });

  it('UNIT-05 una solicitud ya decidida (estado terminal) no se vuelve a evaluar', async () => {
    store.findById.mockResolvedValue({ ...PENDING, status: 'APPROVED' });

    const result = await service.evaluate('app-1', options);

    expect(result).toEqual({ outcome: 'ALREADY_DECIDED' });
    expect(assess).not.toHaveBeenCalled();
  });

  it('UNIT-05 si otro proceso decide primero, el reintento no cambia nada', async () => {
    store.decide.mockResolvedValue(null);

    const result = await service.evaluate('app-1', options);

    expect(result).toEqual({ outcome: 'ALREADY_DECIDED' });
  });

  it('UNIT-05 el vencimiento a 30 días cruza fin de mes y de año sin desfase', async () => {
    const endOfYear = new Date('2026-12-15T08:00:00.000Z');
    const crossing = new CreditDecisionService(
      store as unknown as CreditStore,
      { assess } as unknown as CreditEligibilityService,
      () => endOfYear,
    );

    await crossing.evaluate('app-1', options);

    expect(store.decide.mock.calls[0][0].dueAt.toISOString()).toBe(
      '2027-01-14T08:00:00.000Z',
    );
  });

  it('una solicitud inexistente es un error de trabajo, no una decisión', async () => {
    store.findById.mockResolvedValue(null);

    await expect(service.evaluate('app-x', options)).rejects.toBeInstanceOf(
      CreditApplicationNotFoundError,
    );
  });

  it('evalúa con el monto y el cliente persistidos, no con datos del trabajo', async () => {
    await service.evaluate('app-1', options);

    expect(assess).toHaveBeenCalledWith(
      {
        customerId: 'customer-1',
        orderId: 'order-1',
        amount: { amountMinor: 250_000, currency: 'GTQ' },
      },
      options.context,
    );
  });

  it('con perfil de cliente, consulta el historial con la clave del ERP (customers.id), no con users.id', async () => {
    // La solicitud guarda users.id; las ventas y pagos del ERP usan customers.id.
    store.findById.mockResolvedValue({
      ...PENDING,
      erpCustomerId: 'customer-profile-1',
    });

    await service.evaluate('app-1', options);

    expect(assess).toHaveBeenCalledWith(
      expect.objectContaining({ customerId: 'customer-profile-1' }),
      options.context,
    );
  });
});
