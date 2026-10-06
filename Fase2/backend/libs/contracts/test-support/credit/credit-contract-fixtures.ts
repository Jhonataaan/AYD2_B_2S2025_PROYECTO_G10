/**
 * Fixtures sintéticos de prueba para el contrato crediticio v0.
 * No son datos reales, reglas aprobadas ni exports de producción; pueden
 * cambiar cuando los responsables acuerden la versión compartida.
 */
import type { CreditApplicationResultV1 } from '../../src/credit/credit-application.contracts.js';
import type { CreditEligibilityResultV1 } from '../../src/credit/credit-eligibility.contracts.js';
import type { CreditHistorySnapshotV1 } from '../../src/credit/credit-history.contracts.js';
import type { CreditApplicationDecidedEventV1 } from '../../src/credit/credit-events.contracts.js';

const HISTORY_PERIOD = {
  from: '2026-04-01T00:00:00.000Z',
  to: '2026-10-01T00:00:00.000Z',
} as const;

export const CREDIT_HISTORY_WITH_DATA_FIXTURE = {
  customerId: 'customer-fixture-001',
  generatedAt: '2026-10-01T12:00:00.000Z',
  purchases: {
    status: 'AVAILABLE',
    source: 'erp-fixture',
    observedAt: '2026-10-01T12:00:00.000Z',
    period: HISTORY_PERIOD,
    data: {
      orderCount: 4,
      totalAmount: { amountMinor: 120000, currency: 'GTQ' },
    },
  },
  payments: {
    status: 'AVAILABLE',
    source: 'payments-fixture',
    observedAt: '2026-10-01T12:00:00.000Z',
    period: HISTORY_PERIOD,
    data: {
      dueCount: 4,
      paidOnTimeCount: 3,
      paidLateCount: 1,
      unpaidCount: 0,
    },
  },
  returns: {
    status: 'AVAILABLE',
    source: 'returns-fixture',
    observedAt: '2026-10-01T12:00:00.000Z',
    period: HISTORY_PERIOD,
    data: {
      returnCount: 1,
      returnedAmount: { amountMinor: 10000, currency: 'GTQ' },
    },
  },
  incidents: {
    status: 'AVAILABLE',
    source: 'incidents-fixture',
    observedAt: '2026-10-01T12:00:00.000Z',
    period: HISTORY_PERIOD,
    data: { incidentCount: 0 },
  },
} as const satisfies CreditHistorySnapshotV1;

export const CREDIT_HISTORY_NO_RECORDS_FIXTURE = {
  customerId: 'customer-fixture-no-history',
  generatedAt: '2026-10-01T12:00:00.000Z',
  purchases: { status: 'NO_HISTORY', source: 'erp-fixture' },
  payments: { status: 'NO_HISTORY', source: 'payments-fixture' },
  returns: { status: 'NO_HISTORY', source: 'returns-fixture' },
  incidents: { status: 'NO_HISTORY', source: 'incidents-fixture' },
} as const satisfies CreditHistorySnapshotV1;

export const CREDIT_HISTORY_SOURCE_UNAVAILABLE_FIXTURE = {
  customerId: 'customer-fixture-source-error',
  generatedAt: '2026-10-01T12:00:00.000Z',
  purchases: {
    status: 'UNAVAILABLE',
    source: 'erp-fixture',
    observedAt: '2026-10-01T12:00:00.000Z',
    reasonCode: 'SOURCE_UNAVAILABLE',
  },
  payments: { status: 'NO_HISTORY', source: 'payments-fixture' },
  returns: { status: 'NO_HISTORY', source: 'returns-fixture' },
  incidents: { status: 'NO_HISTORY', source: 'incidents-fixture' },
} as const satisfies CreditHistorySnapshotV1;

export const CREDIT_ELIGIBILITY_FIXTURES = {
  eligible: {
    status: 'ELIGIBLE',
    policyVersion: 'example-policy-v1',
    evaluatedAt: '2026-10-01T12:05:00.000Z',
    publicReasonCodes: [],
  },
  ineligible: {
    status: 'INELIGIBLE',
    policyVersion: 'example-policy-v1',
    evaluatedAt: '2026-10-01T12:05:00.000Z',
    publicReasonCodes: ['POLICY_CRITERIA_NOT_MET'],
  },
  indeterminate: {
    status: 'INDETERMINATE',
    policyVersion: 'example-policy-v1',
    evaluatedAt: '2026-10-01T12:05:00.000Z',
    publicReasonCodes: ['HISTORY_UNAVAILABLE'],
  },
} as const satisfies Record<string, CreditEligibilityResultV1>;

export const CREDIT_APPLICATION_PENDING_FIXTURE = {
  applicationId: 'application-fixture-001',
  orderId: 'order-fixture-001',
  status: 'PENDING_EVALUATION',
  requestedAmount: { amountMinor: 15000, currency: 'GTQ' },
  repaymentPeriodDays: 30,
  publicReasonCodes: [],
  createdAt: '2026-10-01T12:05:00.000Z',
} as const satisfies CreditApplicationResultV1;

export const CREDIT_APPLICATION_DECIDED_EVENT_FIXTURE = {
  eventType: 'credit.application.decided.v1',
  applicationId: 'application-fixture-001',
  orderId: 'order-fixture-001',
  decision: 'REJECTED',
  policyVersion: 'example-policy-v1',
  publicReasonCodes: ['POLICY_CRITERIA_NOT_MET'],
  correlationId: 'correlation-fixture-001',
  occurredAt: '2026-10-01T12:06:00.000Z',
} as const satisfies CreditApplicationDecidedEventV1;
