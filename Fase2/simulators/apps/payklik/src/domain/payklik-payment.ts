import { createHash } from 'node:crypto';

export const PAYKLIK_PAYMENT_METHODS = ['CARD'] as const;
export type PayklikPaymentMethod = (typeof PAYKLIK_PAYMENT_METHODS)[number];

export const PAYKLIK_PAYMENT_STATUSES = [
  'APPROVED',
  'REJECTED',
  'REFUNDED',
] as const;
export type PayklikPaymentStatus = (typeof PAYKLIK_PAYMENT_STATUSES)[number];

export interface CreatePaymentInput {
  orderId: string;
  amountMinor: number;
  currency: string;
  method: PayklikPaymentMethod;
  /** Alias ficticio de la tarjeta; nunca es un PAN ni se devuelve al cliente. */
  paymentToken: string;
}

export interface RefundPaymentInput {
  /** Si se omite, se reembolsa todo el saldo pendiente. */
  amountMinor?: number;
  currency?: string;
}

export interface PayklikRefundRecord {
  refundId: string;
  reference: string;
  idempotencyKey: string;
  amountMinor: number;
  currency: string;
  createdAt: string;
}

/** Registro seguro: no contiene PAN, CVV ni el token de pago recibido. */
export interface PayklikPaymentRecord {
  paymentId: string;
  reference: string;
  authorizationCode: string | null;
  idempotencyKey: string;
  orderId: string;
  amountMinor: number;
  currency: string;
  method: PayklikPaymentMethod;
  status: PayklikPaymentStatus;
  failureCode: string | null;
  refundedAmountMinor: number;
  refunds: PayklikRefundRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface PayklikRefundResult {
  refund: PayklikRefundRecord;
  paymentId: string;
  paymentStatus: PayklikPaymentStatus;
  refundedAmountMinor: number;
  remainingAmountMinor: number;
}

export interface PaginatedPayments {
  data: PayklikPaymentRecord[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export function fingerprintPayment(input: CreatePaymentInput): string {
  const canonicalInput = JSON.stringify({
    orderId: input.orderId,
    amountMinor: input.amountMinor,
    currency: input.currency,
    method: input.method,
    paymentToken: input.paymentToken,
  });

  return createHash('sha256').update(canonicalInput).digest('hex');
}
