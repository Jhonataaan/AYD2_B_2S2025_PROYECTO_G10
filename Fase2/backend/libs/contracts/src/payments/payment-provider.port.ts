import type { Money, OperationContext } from '../common/operation-context.js';

export const PAYMENT_PROVIDER_PORT = Symbol('PAYMENT_PROVIDER_PORT');

/** Métodos que la pasarela procesa; las transferencias y billeteras no pasan por ella. */
export type PaymentProviderMethod = 'CARD';

export type PaymentProviderStatus = 'APPROVED' | 'REJECTED' | 'REFUNDED';

export interface CreateProviderPaymentRequest {
  orderId: string;
  amount: Money;
  method: PaymentProviderMethod;
  /** Alias tokenizado de la tarjeta; jamás un PAN ni un CVV. */
  paymentToken: string;
}

export interface ProviderRefund {
  refundId: string;
  reference: string;
  amount: Money;
  createdAt: string;
}

export interface ProviderPayment {
  paymentId: string;
  reference: string;
  authorizationCode: string | null;
  idempotencyKey: string;
  orderId: string;
  amount: Money;
  status: PaymentProviderStatus;
  failureCode: string | null;
  refundedAmountMinor: number;
  refunds: ProviderRefund[];
  createdAt: string;
  updatedAt: string;
}

export interface RefundProviderPaymentRequest {
  /** Si se omite, se reembolsa el saldo pendiente completo. */
  amount?: Money;
}

export interface ProviderRefundResult {
  refund: ProviderRefund;
  paymentId: string;
  paymentStatus: PaymentProviderStatus;
  refundedAmountMinor: number;
  remainingAmountMinor: number;
}

export interface PaymentProviderContext extends OperationContext {
  /**
   * Clave estable de la operación lógica. Se envía como `Idempotency-Key`:
   * los reintentos de una misma operación deben reutilizarla.
   */
  idempotencyKey: string;
  signal?: AbortSignal;
}

export interface PaymentProviderQueryContext {
  correlationId: string;
  signal?: AbortSignal;
}

export interface PaymentProviderPort {
  createPayment(
    request: CreateProviderPaymentRequest,
    context: PaymentProviderContext,
  ): Promise<ProviderPayment>;
  getPayment(
    paymentId: string,
    context: PaymentProviderQueryContext,
  ): Promise<ProviderPayment>;
  /**
   * Consulta el resultado de una operación por su llave. Devuelve `null` si el
   * proveedor no la procesó, para decidir si reintentar sin cobrar dos veces.
   */
  findPaymentByIdempotencyKey(
    idempotencyKey: string,
    context: PaymentProviderQueryContext,
  ): Promise<ProviderPayment | null>;
  refundPayment(
    paymentId: string,
    request: RefundProviderPaymentRequest,
    context: PaymentProviderContext,
  ): Promise<ProviderRefundResult>;
}
