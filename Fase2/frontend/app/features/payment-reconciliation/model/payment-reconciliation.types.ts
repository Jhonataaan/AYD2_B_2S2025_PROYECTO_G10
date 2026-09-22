import type { Money } from '../../../orders/types';
import type { PaymentStatus } from '../../payments/model/payment.types';

export type ReconciliationOutcome =
  | 'APPROVED'
  | 'REJECTED'
  | 'STILL_UNKNOWN'
  | 'NEEDS_REVIEW'
  | 'ALREADY_RESOLVED'
  | 'IN_PROGRESS';

/** Resultados que se registran en la bitácora (los dos últimos no cambian nada). */
export type ReconciliationLoggedOutcome = Exclude<
  ReconciliationOutcome,
  'ALREADY_RESOLVED' | 'IN_PROGRESS'
>;

export type ReconciliationTrigger = 'WORKER' | 'MANUAL';

export interface ReconciliationJob {
  id: string;
  status: string;
  attemptCount: number;
  lastErrorCode: string | null;
}

export interface ReconciliationItem {
  paymentId: string;
  orderId: string;
  orderNumber: string;
  status: PaymentStatus;
  amount: Money;
  amountFormatted: string;
  channel: string;
  createdAt: string;
  updatedAt: string;
  ageSeconds: number;
  lastErrorCode: string | null;
  job: ReconciliationJob | null;
  needsAttention: boolean;
}

export interface ReconciliationEntry {
  id: string;
  paymentId: string;
  orderId: string;
  orderNumber: string;
  trigger: ReconciliationTrigger;
  outcome: ReconciliationLoggedOutcome;
  previousStatus: PaymentStatus;
  newStatus: PaymentStatus;
  errorCode: string | null;
  createdAt: string;
}

export interface ReconciliationSummary {
  unknown: number;
  pendingStale: number;
  needsAttention: number;
  resolvedLast24h: number;
  oldestUnresolvedSeconds: number | null;
}

export interface ReconciliationOverview {
  summary: ReconciliationSummary;
  items: ReconciliationItem[];
  history: ReconciliationEntry[];
  generatedAt: string;
}

export interface ReconciliationResult {
  paymentId: string;
  outcome: ReconciliationOutcome;
  status: PaymentStatus;
  errorCode: string | null;
}
