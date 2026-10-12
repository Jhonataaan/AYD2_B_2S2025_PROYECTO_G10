import type { CreditHistorySnapshotV1 } from '@sgo/contracts';
import {
  CREDIT_POLICY_V1_DEFAULTS,
  type CreditPolicyConfig,
} from '../src/domain/credit-policy.js';

/** Reloj fijo de las pruebas: ninguna depende de la hora real de la máquina. */
export const NOW = new Date('2026-10-11T12:00:00.000Z');

const PERIOD = {
  from: '2026-04-11T00:00:00.000Z',
  to: '2026-10-11T00:00:00.000Z',
} as const;

const OBSERVED_AT = '2026-10-10T12:00:00.000Z';

type SnapshotOverrides = Partial<
  Pick<CreditHistorySnapshotV1, 'purchases' | 'payments' | 'returns' | 'incidents'>
>;

/** Historial base de un cliente que cumple la política v1 por defecto. */
export function buildSnapshot(
  overrides: SnapshotOverrides = {},
): CreditHistorySnapshotV1 {
  return {
    customerId: 'customer-under-test',
    generatedAt: OBSERVED_AT,
    purchases: {
      status: 'AVAILABLE',
      source: 'test-erp',
      observedAt: OBSERVED_AT,
      period: PERIOD,
      data: {
        orderCount: 4,
        totalAmount: { amountMinor: 120_000, currency: 'GTQ' },
      },
    },
    payments: {
      status: 'AVAILABLE',
      source: 'test-erp',
      observedAt: OBSERVED_AT,
      period: PERIOD,
      data: { dueCount: 4, paidOnTimeCount: 3, paidLateCount: 1, unpaidCount: 0 },
    },
    returns: {
      status: 'AVAILABLE',
      source: 'test-erp',
      observedAt: OBSERVED_AT,
      period: PERIOD,
      data: {
        returnCount: 1,
        returnedAmount: { amountMinor: 10_000, currency: 'GTQ' },
      },
    },
    incidents: {
      status: 'AVAILABLE',
      source: 'test-local',
      observedAt: OBSERVED_AT,
      period: PERIOD,
      data: { incidentCount: 0 },
    },
    ...overrides,
  };
}

export function buildConfig(
  overrides: Partial<CreditPolicyConfig> = {},
): CreditPolicyConfig {
  return { ...CREDIT_POLICY_V1_DEFAULTS, ...overrides };
}
