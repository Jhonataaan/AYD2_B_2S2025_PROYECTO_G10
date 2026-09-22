import type { Money } from '../common/operation-context.js';
import type { PaymentStatus } from './payment.contracts.js';

/** Trabajo del Outbox que reconcilia un cobro cuyo resultado quedó desconocido. */
export const PAYMENT_RECONCILIATION_JOB_TYPE =
  'payments.charge-reconciliation.v1';

/** Solo identificadores: el consumidor recupera el resto desde el agregado. */
export interface PaymentReconciliationJobPayload extends Record<
  string,
  unknown
> {
  paymentId: string;
  orderId: string;
}

/** Llave estable: un solo trabajo de conciliación por cobro. */
export function paymentReconciliationDeduplicationKey(paymentId: string): string {
  return `payment-reconciliation:${paymentId}`;
}

export type PaymentReconciliationTrigger = 'WORKER' | 'MANUAL';

/**
 * Resultado de una conciliación:
 * - `APPROVED` / `REJECTED`: el cobro quedó resuelto.
 * - `STILL_UNKNOWN`: la pasarela no respondió; se reintenta con la misma llave.
 * - `NEEDS_REVIEW`: la pasarela respondió con datos incoherentes; requiere a Finanzas.
 * - `ALREADY_RESOLVED` / `IN_PROGRESS`: no hubo cambios y no se registran.
 */
export const PAYMENT_RECONCILIATION_OUTCOMES = [
  'APPROVED',
  'REJECTED',
  'STILL_UNKNOWN',
  'NEEDS_REVIEW',
  'ALREADY_RESOLVED',
  'IN_PROGRESS',
] as const;

export type PaymentReconciliationOutcome =
  (typeof PAYMENT_RECONCILIATION_OUTCOMES)[number];

export interface PaymentReconciliationJobDto {
  id: string;
  status: string;
  attemptCount: number;
  lastErrorCode: string | null;
}

export interface PaymentReconciliationItemDto {
  paymentId: string;
  orderId: string;
  orderNumber: string;
  status: PaymentStatus;
  amount: Money;
  amountFormatted: string;
  channel: string;
  createdAt: string;
  updatedAt: string;
  /** Segundos desde que el cobro quedó sin resultado definitivo. */
  ageSeconds: number;
  lastErrorCode: string | null;
  job: PaymentReconciliationJobDto | null;
  /** El trabajo agotó sus reintentos automáticos y espera a Finanzas. */
  needsAttention: boolean;
}

export interface PaymentReconciliationEntryDto {
  id: string;
  paymentId: string;
  orderId: string;
  orderNumber: string;
  trigger: PaymentReconciliationTrigger;
  outcome: PaymentReconciliationOutcome;
  previousStatus: PaymentStatus;
  newStatus: PaymentStatus;
  errorCode: string | null;
  createdAt: string;
}

export interface PaymentReconciliationSummaryDto {
  unknown: number;
  pendingStale: number;
  needsAttention: number;
  resolvedLast24h: number;
  oldestUnresolvedSeconds: number | null;
}

export interface PaymentReconciliationOverviewDto {
  summary: PaymentReconciliationSummaryDto;
  items: PaymentReconciliationItemDto[];
  history: PaymentReconciliationEntryDto[];
  generatedAt: string;
}

export interface PaymentReconciliationResultDto {
  paymentId: string;
  outcome: PaymentReconciliationOutcome;
  status: PaymentStatus;
  errorCode: string | null;
}
