import { describe, expect, it } from 'vitest';
import {
  buildConfig,
  buildSnapshot,
  NOW,
} from '../../test/credit-test-builders.js';
import {
  assessAmount,
  CREDIT_POLICY_RULES,
  evaluateCreditPolicy,
} from './credit-policy.js';
import { normalizeCreditSignals } from './credit-signals.js';

const AMOUNT = { amountMinor: 250_000, currency: 'GTQ' };

function evaluate(
  snapshot = buildSnapshot(),
  overrides: { amount?: typeof AMOUNT; now?: Date } = {},
  config = buildConfig(),
) {
  return evaluateCreditPolicy(
    {
      amount: overrides.amount ?? AMOUNT,
      signals: normalizeCreditSignals(snapshot, config.currency),
      now: overrides.now ?? NOW,
    },
    config,
  );
}

describe('UNIT-01 señales elegibles devuelven la decisión y la versión correctas', () => {
  it('un cliente que cumple todas las reglas es elegible con versión y vigencia', () => {
    const decision = evaluate();

    expect(decision.status).toBe('ELIGIBLE');
    expect(decision.policyVersion).toBe('v1.1.0');
    expect(decision.publicReasonCodes).toEqual([]);
    expect(decision.evaluatedAt).toBe(NOW.toISOString());
    expect(decision.validUntil).toBe('2026-10-11T12:15:00.000Z');
    expect(decision.checks.every((check) => check.passed)).toBe(true);
  });

  it('la misma entrada, reloj y política producen siempre la misma decisión', () => {
    expect(evaluate()).toEqual(evaluate());
  });

  it('solo evalúa reglas conocidas', () => {
    const rules = evaluate().checks.map((check) => check.rule);
    expect(rules.every((rule) => CREDIT_POLICY_RULES.includes(rule))).toBe(true);
  });
});

describe('UNIT-02 el mal comportamiento produce rechazo con razón pública definida', () => {
  it('un pago vencido sin pagar rechaza con la razón pública de política', () => {
    const snapshot = buildSnapshot({
      payments: {
        status: 'AVAILABLE',
        source: 'test',
        observedAt: '2026-10-10T12:00:00.000Z',
        period: { from: '2026-04-11T00:00:00.000Z', to: '2026-10-11T00:00:00.000Z' },
        data: { dueCount: 4, paidOnTimeCount: 3, paidLateCount: 0, unpaidCount: 1 },
      },
    });

    const decision = evaluate(snapshot);

    expect(decision.status).toBe('INELIGIBLE');
    expect(decision.publicReasonCodes).toEqual(['POLICY_CRITERIA_NOT_MET']);
    expect(
      decision.checks.find((c) => c.rule === 'NO_UNPAID_PAYMENTS')?.passed,
    ).toBe(false);
  });

  it('demasiados pagos tardíos rechazan, y el límite exacto todavía pasa', () => {
    const withLate = (paidLateCount: number) =>
      buildSnapshot({
        payments: {
          status: 'AVAILABLE',
          source: 'test',
          observedAt: '2026-10-10T12:00:00.000Z',
          period: { from: '2026-04-11T00:00:00.000Z', to: '2026-10-11T00:00:00.000Z' },
          data: {
            dueCount: 4,
            paidOnTimeCount: 4 - paidLateCount,
            paidLateCount,
            unpaidCount: 0,
          },
        },
      });

    expect(evaluate(withLate(1)).status).toBe('ELIGIBLE'); // 25 % = límite
    expect(evaluate(withLate(2)).status).toBe('INELIGIBLE'); // 50 %
  });

  it('devoluciones por encima del límite del monto comprado rechazan', () => {
    const snapshot = buildSnapshot({
      returns: {
        status: 'AVAILABLE',
        source: 'test',
        observedAt: '2026-10-10T12:00:00.000Z',
        period: { from: '2026-04-11T00:00:00.000Z', to: '2026-10-11T00:00:00.000Z' },
        data: {
          returnCount: 3,
          returnedAmount: { amountMinor: 60_000, currency: 'GTQ' }, // 50 %
        },
      },
    });

    expect(evaluate(snapshot).status).toBe('INELIGIBLE');
  });

  it('incidencias por encima del límite rechazan', () => {
    const snapshot = buildSnapshot({
      incidents: {
        status: 'AVAILABLE',
        source: 'test',
        observedAt: '2026-10-10T12:00:00.000Z',
        period: { from: '2026-04-11T00:00:00.000Z', to: '2026-10-11T00:00:00.000Z' },
        data: { incidentCount: 3 },
      },
    });

    expect(evaluate(snapshot).status).toBe('INELIGIBLE');
  });

  it('los límites vienen de la configuración, no de las reglas', () => {
    const strict = buildConfig({ maxLatePaymentRatio: 0, version: 'v1.1.0' });

    const decision = evaluate(buildSnapshot(), {}, strict);

    expect(decision.status).toBe('INELIGIBLE');
    expect(decision.policyVersion).toBe('v1.1.0');
  });
});

describe('UNIT-03 sin historial o incompleto devuelve un estado distinto del error técnico', () => {
  it('sin registros de compras es no elegible por historia insuficiente, no por mora', () => {
    const decision = evaluate(
      buildSnapshot({
        purchases: { status: 'NO_HISTORY', source: 'test' },
      }),
    );

    expect(decision.status).toBe('INELIGIBLE');
    expect(decision.publicReasonCodes).toEqual(['INSUFFICIENT_HISTORY']);
  });

  it('menos compras que el mínimo también es historia insuficiente', () => {
    const decision = evaluate(
      buildSnapshot({
        purchases: {
          status: 'AVAILABLE',
          source: 'test',
          observedAt: '2026-10-10T12:00:00.000Z',
          period: { from: '2026-04-11T00:00:00.000Z', to: '2026-10-11T00:00:00.000Z' },
          data: {
            orderCount: 1,
            totalAmount: { amountMinor: 30_000, currency: 'GTQ' },
          },
        },
      }),
    );

    expect(decision.publicReasonCodes).toEqual(['INSUFFICIENT_HISTORY']);
  });

  it('una fuente caída es no evaluable, nunca un rechazo financiero', () => {
    const decision = evaluate(
      buildSnapshot({
        payments: {
          status: 'UNAVAILABLE',
          source: 'test',
          observedAt: '2026-10-10T12:00:00.000Z',
          reasonCode: 'SOURCE_TIMEOUT',
        },
      }),
    );

    expect(decision.status).toBe('INDETERMINATE');
    expect(decision.publicReasonCodes).toEqual(['HISTORY_UNAVAILABLE']);
    expect(decision.validUntil).toBeUndefined();
  });

  it('datos incoherentes (conteo negativo) se tratan como no disponibles', () => {
    const decision = evaluate(
      buildSnapshot({
        incidents: {
          status: 'AVAILABLE',
          source: 'test',
          observedAt: '2026-10-10T12:00:00.000Z',
          period: { from: '2026-04-11T00:00:00.000Z', to: '2026-10-11T00:00:00.000Z' },
          data: { incidentCount: -1 },
        },
      }),
    );

    expect(decision.status).toBe('INDETERMINATE');
  });

  it('una observación más antigua que la frescura permitida es no evaluable', () => {
    const decision = evaluate(buildSnapshot(), {
      now: new Date('2026-12-15T12:00:00.000Z'),
    });

    expect(decision.status).toBe('INDETERMINATE');
    expect(decision.publicReasonCodes).toEqual(['HISTORY_OUTDATED']);
  });

  it('sin pagos realizados no alcanza el historial, aunque existan compras', () => {
    const decision = evaluate(
      buildSnapshot({
        payments: { status: 'NO_HISTORY', source: 'test' },
        returns: { status: 'NO_HISTORY', source: 'test' },
        incidents: { status: 'NO_HISTORY', source: 'test' },
      }),
    );

    expect(decision.status).toBe('INELIGIBLE');
    expect(decision.publicReasonCodes).toEqual(['INSUFFICIENT_HISTORY']);
    expect(decision.checks.find((check) => check.rule === 'HAS_PAYMENT_HISTORY')?.passed).toBe(false);
  });

  it('dos checkouts sin pagar no fabrican elegibilidad', () => {
    const decision = evaluate(buildSnapshot({
      purchases: {
        status: 'AVAILABLE', source: 'test', observedAt: '2026-10-10T12:00:00.000Z',
        period: { from: '2026-04-11T00:00:00.000Z', to: '2026-10-11T00:00:00.000Z' },
        data: { orderCount: 2, totalAmount: { amountMinor: 20_000, currency: 'GTQ' } },
      },
      payments: {
        status: 'AVAILABLE', source: 'test', observedAt: '2026-10-10T12:00:00.000Z',
        period: { from: '2026-04-11T00:00:00.000Z', to: '2026-10-11T00:00:00.000Z' },
        data: { dueCount: 0, paidOnTimeCount: 0, paidLateCount: 0, unpaidCount: 0 },
      },
    }));

    expect(decision.status).toBe('INELIGIBLE');
    expect(decision.publicReasonCodes).toEqual(['INSUFFICIENT_HISTORY']);
  });

  it('en el límite exacto de frescura todavía es evaluable', () => {
    const decision = evaluate(buildSnapshot(), {
      now: new Date('2026-11-09T12:00:00.000Z'), // 30 días después
    });

    expect(decision.status).toBe('ELIGIBLE');
  });
});

describe('UNIT-04 límites, moneda y cambio de importe invalidan o revalidan según la política', () => {
  it('un monto sobre el límite no es soportado', () => {
    const decision = evaluate(buildSnapshot(), {
      amount: { amountMinor: 5_000_001, currency: 'GTQ' },
    });

    expect(decision.status).toBe('INELIGIBLE');
    expect(decision.publicReasonCodes).toEqual(['AMOUNT_NOT_SUPPORTED']);
  });

  it('el monto exactamente en el límite es soportado', () => {
    const decision = evaluate(buildSnapshot(), {
      amount: { amountMinor: 5_000_000, currency: 'GTQ' },
    });

    expect(decision.status).toBe('ELIGIBLE');
  });

  it('una moneda distinta a la de la política no es soportada', () => {
    const decision = evaluate(buildSnapshot(), {
      amount: { amountMinor: 1_000, currency: 'USD' },
    });

    expect(decision.publicReasonCodes).toEqual(['AMOUNT_NOT_SUPPORTED']);
  });

  it('un monto cero o fraccionario no es soportado', () => {
    const config = buildConfig();
    expect(assessAmount({ amountMinor: 0, currency: 'GTQ' }, config).passed).toBe(
      false,
    );
    expect(
      assessAmount({ amountMinor: 10.5, currency: 'GTQ' }, config).passed,
    ).toBe(false);
  });

  it('un cambio de importe se revalida: el mismo historial da resultados distintos por monto', () => {
    const snapshot = buildSnapshot();

    const small = evaluate(snapshot, {
      amount: { amountMinor: 250_000, currency: 'GTQ' },
    });
    const larger = evaluate(snapshot, {
      amount: { amountMinor: 5_000_001, currency: 'GTQ' },
    });

    expect(small.status).toBe('ELIGIBLE');
    expect(larger.status).toBe('INELIGIBLE');
    expect(larger.publicReasonCodes).toEqual(['AMOUNT_NOT_SUPPORTED']);
  });

  it('la vigencia de la elegibilidad se calcula con la configuración y no se extiende', () => {
    const decision = evaluate(buildSnapshot(), {}, buildConfig({ eligibilityValidityMs: 60_000 }));

    expect(decision.validUntil).toBe('2026-10-11T12:01:00.000Z');
  });

  it('el rechazo por monto no necesita ni evalúa el historial', () => {
    const decision = evaluate(buildSnapshot(), {
      amount: { amountMinor: 9_999_999, currency: 'GTQ' },
    });

    expect(decision.checks).toHaveLength(1);
    expect(decision.checks[0].rule).toBe('AMOUNT_WITHIN_LIMIT');
  });
});
