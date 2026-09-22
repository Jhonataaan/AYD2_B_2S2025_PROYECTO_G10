import type { Money } from '../common/operation-context.js';
import type { ChannelName } from '../auth/auth.constants.js';
import type {
  PaymentAttemptKind,
  PaymentAttemptStatus,
} from './payment.contracts.js';

/**
 * Un renglón de la auditoría fiscal de cobros: orden, canal, fecha y resultado
 * de cada intento (cobro o reembolso), sin datos sensibles de tarjeta.
 */
export interface PaymentAuditEntryDto {
  attemptId: string;
  paymentId: string;
  orderId: string;
  orderNumber: string;
  kind: PaymentAttemptKind;
  channel: ChannelName;
  amount: Money;
  amountFormatted: string;
  /** Estado final del intento: APPROVED, REJECTED, UNKNOWN o REFUNDED. */
  result: PaymentAttemptStatus;
  errorCode: string | null;
  /** Referencia del comprobante o de la pasarela; nunca el alias de la tarjeta. */
  reference: string | null;
  actorId: string | null;
  correlationId: string;
  createdAt: string;
  finishedAt: string | null;
}

export const PAYMENT_AUDIT_RESULTS = [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'UNKNOWN',
  'REFUNDED',
] as const;
export type PaymentAuditResult = (typeof PAYMENT_AUDIT_RESULTS)[number];

export const PAYMENT_AUDIT_KINDS: readonly PaymentAttemptKind[] = [
  'CHARGE',
  'REFUND',
];
