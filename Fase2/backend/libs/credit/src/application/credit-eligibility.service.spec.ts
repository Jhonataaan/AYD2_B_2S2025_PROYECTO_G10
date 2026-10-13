import { describe, expect, it, vi } from 'vitest';
import type { CreditHistorySnapshotV1 } from '@sgo/contracts';
import {
  buildConfig,
  buildSnapshot,
  NOW,
} from '../../test/credit-test-builders.js';
import { CreditEligibilityService } from './credit-eligibility.service.js';

const QUERY = {
  customerId: 'customer-1',
  orderId: 'order-1',
  amount: { amountMinor: 250_000, currency: 'GTQ' },
};
const CONTEXT = { correlationId: 'corr-1' };

function build(snapshot: CreditHistorySnapshotV1 = buildSnapshot()) {
  const getCustomerCreditHistory = vi.fn(async () => snapshot);
  const service = new CreditEligibilityService(
    { getCustomerCreditHistory },
    buildConfig(),
    () => NOW,
  );
  return { service, getCustomerCreditHistory };
}

describe('CreditEligibilityService', () => {
  it('devuelve el resultado público de un cliente elegible', async () => {
    const { service } = build();

    const result = await service.evaluateEligibility(QUERY, CONTEXT);

    expect(result).toEqual({
      status: 'ELIGIBLE',
      policyVersion: 'v1.1.0',
      evaluatedAt: NOW.toISOString(),
      validUntil: '2026-10-11T12:15:00.000Z',
      publicReasonCodes: [],
    });
  });

  it('el resultado público no expone las reglas internas ni el historial', async () => {
    const { service } = build();

    const result = await service.evaluateEligibility(QUERY, CONTEXT);

    expect(Object.keys(result).sort()).toEqual([
      'evaluatedAt',
      'policyVersion',
      'publicReasonCodes',
      'status',
      'validUntil',
    ]);
  });

  it('un monto no soportado se rechaza sin consultar el historial', async () => {
    const { service, getCustomerCreditHistory } = build();

    const result = await service.evaluateEligibility(
      { ...QUERY, amount: { amountMinor: 9_000_000, currency: 'GTQ' } },
      CONTEXT,
    );

    expect(result.publicReasonCodes).toEqual(['AMOUNT_NOT_SUPPORTED']);
    expect(getCustomerCreditHistory).not.toHaveBeenCalled();
  });

  it('un historial no disponible produce un resultado indeterminado', async () => {
    const { service } = build(
      buildSnapshot({
        purchases: {
          status: 'UNAVAILABLE',
          source: 'erp-core',
          observedAt: NOW.toISOString(),
          reasonCode: 'SOURCE_TIMEOUT',
        },
      }),
    );

    const result = await service.evaluateEligibility(QUERY, CONTEXT);

    expect(result.status).toBe('INDETERMINATE');
    expect(result.validUntil).toBeUndefined();
  });

  it('assess devuelve además las reglas evaluadas para auditar la decisión', async () => {
    const { service } = build();

    const decision = await service.assess(QUERY, CONTEXT);

    expect(decision.checks.length).toBeGreaterThan(0);
  });

  it('consulta el historial del cliente de la consulta con su correlación', async () => {
    const { service, getCustomerCreditHistory } = build();

    await service.evaluateEligibility(QUERY, CONTEXT);

    expect(getCustomerCreditHistory).toHaveBeenCalledWith(
      { customerId: 'customer-1' },
      CONTEXT,
    );
  });
});
