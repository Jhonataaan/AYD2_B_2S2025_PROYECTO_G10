import type {
  ChannelName,
  PaymentAttemptStatus,
  PaymentMethod,
  PaymentStatus,
} from '@sgo/contracts';
import type {
  PaymentAttemptRecord,
  PaymentRecord,
} from '../../domain/payment.js';

export const PAYMENTS_REPOSITORY = Symbol('PAYMENTS_REPOSITORY');

/** Ya existe un cobro con la misma `Idempotency-Key`. */
export class PaymentIdempotencyConflictError extends Error {
  constructor() {
    super('Ya existe un cobro con esa llave de idempotencia.');
    this.name = 'PaymentIdempotencyConflictError';
  }
}

/** La orden ya tiene un cobro vigente (pendiente, en verificación o aprobado). */
export class ActivePaymentExistsError extends Error {
  constructor() {
    super('La orden ya tiene un cobro vigente.');
    this.name = 'ActivePaymentExistsError';
  }
}

/** El estado del cobro cambió y la operación ya no es válida. */
export class PaymentStateConflictError extends Error {
  constructor(message = 'El cobro cambió mientras se procesaba la operación.') {
    super(message);
    this.name = 'PaymentStateConflictError';
  }
}

export interface NewPaymentInput {
  paymentId: string;
  attemptId: string;
  orderId: string;
  customerId: string;
  channel: ChannelName;
  method: PaymentMethod;
  amountMinor: number;
  currency: string;
  idempotencyKey: string;
  requestFingerprint: string;
  paymentToken: string | null;
  providerIdempotencyKey: string;
  actorId: string | null;
  correlationId: string;
}

export interface ResolveChargeInput {
  paymentId: string;
  attemptId: string;
  paymentStatus: Extract<PaymentStatus, 'APPROVED' | 'REJECTED' | 'UNKNOWN'>;
  attemptStatus: Extract<
    PaymentAttemptStatus,
    'APPROVED' | 'REJECTED' | 'UNKNOWN'
  >;
  providerPaymentId?: string | null;
  providerReference?: string | null;
  authorizationCode?: string | null;
  failureCode?: string | null;
  errorCode?: string | null;
}

export interface StartRefundInput {
  paymentId: string;
  attemptId: string;
  operationKey: string;
  providerIdempotencyKey: string;
  amountMinor: number;
  currency: string;
  actorId: string | null;
  channel: ChannelName;
  correlationId: string;
}

export interface ResolveRefundInput {
  paymentId: string;
  attemptId: string;
  attemptStatus: Extract<
    PaymentAttemptStatus,
    'REFUNDED' | 'REJECTED' | 'UNKNOWN'
  >;
  providerReference?: string | null;
  errorCode?: string | null;
}

/**
 * Persistencia de pagos. Las operaciones que cambian estado son condicionales
 * (solo desde PENDING/UNKNOWN), de modo que aplicar dos veces el mismo
 * resultado no altera el saldo ni duplica efectos.
 */
export interface PaymentsRepositoryPort {
  findById(paymentId: string): Promise<PaymentRecord | null>;
  findByIdempotencyKey(idempotencyKey: string): Promise<PaymentRecord | null>;
  findActiveByOrderId(orderId: string): Promise<PaymentRecord | null>;
  listByOrderId(orderId: string): Promise<PaymentRecord[]>;
  listAttempts(paymentId: string): Promise<PaymentAttemptRecord[]>;

  /** Crea el cobro y su primer intento en una transacción breve. */
  createPaymentWithAttempt(
    input: NewPaymentInput,
  ): Promise<{ payment: PaymentRecord; attempt: PaymentAttemptRecord }>;
  resolveCharge(input: ResolveChargeInput): Promise<PaymentRecord>;

  findLatestRefundAttempt(
    paymentId: string,
    operationKey: string,
  ): Promise<PaymentAttemptRecord | null>;
  /** Bloquea el cobro, lo marca REFUND_PENDING y registra el intento de reembolso. */
  startRefund(
    input: StartRefundInput,
  ): Promise<{ payment: PaymentRecord; attempt: PaymentAttemptRecord }>;
  resolveRefund(input: ResolveRefundInput): Promise<PaymentRecord>;
}
