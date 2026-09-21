import { createHash } from 'node:crypto';
import type {
  ChannelName,
  Money,
  PaymentAttemptDto,
  PaymentAttemptKind,
  PaymentAttemptStatus,
  PaymentDto,
  PaymentMethod,
  PaymentStatus,
} from '@sgo/contracts';

/** Estados en los que una orden ya tiene un cobro vigente y no admite otro. */
export const ACTIVE_PAYMENT_STATUSES: readonly PaymentStatus[] = [
  'PENDING',
  'UNKNOWN',
  'APPROVED',
  'REFUND_PENDING',
];

export interface PaymentRecord {
  id: string;
  orderId: string;
  customerId: string;
  channel: ChannelName;
  method: PaymentMethod;
  amountMinor: number;
  currency: string;
  status: PaymentStatus;
  idempotencyKey: string;
  requestFingerprint: string;
  /** Alias ficticio de la tarjeta; nunca es un PAN y jamás se devuelve al cliente. */
  paymentToken: string | null;
  providerPaymentId: string | null;
  providerReference: string | null;
  authorizationCode: string | null;
  failureCode: string | null;
  refundedAmountMinor: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface PaymentAttemptRecord {
  id: string;
  paymentId: string;
  kind: PaymentAttemptKind;
  attemptNumber: number;
  /** `Idempotency-Key` de la operación (cobro o reembolso). */
  operationKey: string;
  /** Llave estable enviada a PayKlik: se reutiliza en los reintentos de la operación. */
  providerIdempotencyKey: string;
  amountMinor: number;
  currency: string;
  status: PaymentAttemptStatus;
  providerReference: string | null;
  errorCode: string | null;
  actorId: string | null;
  channel: ChannelName;
  correlationId: string;
  startedAt: Date;
  finishedAt: Date | null;
}

export function fingerprintPaymentRequest(input: {
  orderId: string;
  method: PaymentMethod;
  amount: Money;
  paymentToken: string | null;
  reference: string | null;
}): string {
  return createHash('sha256')
    .update(
      JSON.stringify([
        input.orderId,
        input.method,
        input.amount.amountMinor,
        input.amount.currency,
        input.paymentToken,
        input.reference,
      ]),
    )
    .digest('hex');
}

export function formatMoney(amountMinor: number, currency: string): string {
  return `${currency} ${(amountMinor / 100).toFixed(2)}`;
}

const FAILURE_MESSAGES: Record<string, string> = {
  CARD_DECLINED:
    'La tarjeta fue rechazada por el emisor. Intenta con otro medio de pago.',
};

const GENERIC_FAILURE_MESSAGE =
  'No fue posible procesar el pago en este momento. Intenta nuevamente.';

export function failureMessageFor(record: PaymentRecord): string | null {
  if (record.status !== 'REJECTED') return null;
  return (
    (record.failureCode && FAILURE_MESSAGES[record.failureCode]) ||
    GENERIC_FAILURE_MESSAGE
  );
}

export function toPaymentAttemptDto(
  attempt: PaymentAttemptRecord,
): PaymentAttemptDto {
  return {
    id: attempt.id,
    kind: attempt.kind,
    attemptNumber: attempt.attemptNumber,
    status: attempt.status,
    amount: { amountMinor: attempt.amountMinor, currency: attempt.currency },
    errorCode: attempt.errorCode,
    channel: attempt.channel,
    correlationId: attempt.correlationId,
    startedAt: attempt.startedAt.toISOString(),
    finishedAt: attempt.finishedAt?.toISOString() ?? null,
  };
}

/** La vista del cliente no incluye llaves, alias de tarjeta ni identificadores del proveedor. */
export function toPaymentDto(
  record: PaymentRecord,
  attempts?: PaymentAttemptRecord[],
): PaymentDto {
  return {
    id: record.id,
    orderId: record.orderId,
    method: record.method,
    status: record.status,
    amount: { amountMinor: record.amountMinor, currency: record.currency },
    amountFormatted: formatMoney(record.amountMinor, record.currency),
    refundedAmount: {
      amountMinor: record.refundedAmountMinor,
      currency: record.currency,
    },
    reference: record.providerReference,
    failureCode: record.failureCode,
    failureMessage: failureMessageFor(record),
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    ...(attempts ? { attempts: attempts.map(toPaymentAttemptDto) } : {}),
  };
}
