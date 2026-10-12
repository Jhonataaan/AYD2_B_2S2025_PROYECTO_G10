import type { ErpCustomerCreditHistoryResponse } from '../../src/erp/erp-credit-history.port.js';

export const ERP_CREDIT_FIXTURES: Record<string, ErpCustomerCreditHistoryResponse> = {
  // 1. Cliente con historial y buen comportamiento
  'customer-fixture-001': {
    customerId: 'customer-fixture-001',
    hasHistory: true,
    observedAt: '2026-10-01T12:00:00.000Z',
    period: {
      from: '2026-04-01T00:00:00.000Z',
      to: '2026-10-01T00:00:00.000Z',
    },
    purchases: {
      orderCount: 4,
      totalAmount: { amountMinor: 120000, currency: 'GTQ' },
    },
    payments: {
      dueCount: 4,
      paidOnTimeCount: 3,
      paidLateCount: 1,
      unpaidCount: 0,
    },
    returns: {
      returnCount: 1,
      returnedAmount: { amountMinor: 10000, currency: 'GTQ' },
    },
  },

  // 2. Cliente sin historial previo en el ERP
  'customer-fixture-no-history': {
    customerId: 'customer-fixture-no-history',
    hasHistory: false,
    observedAt: '2026-10-01T12:00:00.000Z',
    period: {
      from: '2026-04-01T00:00:00.000Z',
      to: '2026-10-01T00:00:00.000Z',
    },
  },

  // 3. Cliente con alto riesgo financiero
  'customer-fixture-risky': {
    customerId: 'customer-fixture-risky',
    hasHistory: true,
    observedAt: '2026-10-01T12:00:00.000Z',
    period: {
      from: '2026-04-01T00:00:00.000Z',
      to: '2026-10-01T00:00:00.000Z',
    },
    purchases: {
      orderCount: 5,
      totalAmount: { amountMinor: 350000, currency: 'GTQ' },
    },
    payments: {
      dueCount: 6,
      paidOnTimeCount: 1,
      paidLateCount: 3,
      unpaidCount: 2,
    },
    returns: {
      returnCount: 3,
      returnedAmount: { amountMinor: 80000, currency: 'GTQ' },
    },
  },
};