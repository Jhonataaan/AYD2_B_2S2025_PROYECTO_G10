export const PAYKLIK_SCENARIOS = [
  'SUCCESS',
  'REJECTED',
  'HTTP_500',
  'TIMEOUT_BEFORE_PROCESSING',
  'TIMEOUT_AFTER_PROCESSING',
  'INTERMITTENT_FAILURE',
  'FAIL_FIRST_N',
] as const;

export type PayklikScenarioType = (typeof PAYKLIK_SCENARIOS)[number];

export const PAYKLIK_PAYMENT_STATUSES = [
  'APPROVED',
  'REJECTED',
  'REFUNDED',
] as const;

export type PayklikPaymentStatus = (typeof PAYKLIK_PAYMENT_STATUSES)[number];

export interface PayklikScenarioState {
  scenario: PayklikScenarioType;
  remainingFailures: number;
  delayMs: number;
  requestCount: number;
  updatedAt: string;
}

export interface SetPayklikScenarioRequest {
  scenario: PayklikScenarioType;
  failFirstN?: number;
  delayMs?: number;
}

export interface PayklikRefundRecord {
  refundId: string;
  reference: string;
  idempotencyKey: string;
  amountMinor: number;
  currency: string;
  createdAt: string;
}

/** Registro técnico del simulador: no contiene PAN, CVV ni el token de pago. */
export interface PayklikPaymentRecord {
  paymentId: string;
  reference: string;
  authorizationCode: string | null;
  idempotencyKey: string;
  orderId: string;
  amountMinor: number;
  currency: string;
  method: 'CARD';
  status: PayklikPaymentStatus;
  failureCode: string | null;
  refundedAmountMinor: number;
  refunds: PayklikRefundRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedPayklikPayments {
  data: PayklikPaymentRecord[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface PayklikSimulatorHealth {
  status: 'ok' | 'ready' | 'down';
  service: string;
  timestamp: string;
}
