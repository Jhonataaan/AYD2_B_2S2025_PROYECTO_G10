import type {
  AuthUserContext,
  CreatePaymentRequestDto,
  OperationContext,
  PaymentDto,
  RefundPaymentRequestDto,
} from '@sgo/contracts';

export const PAYMENT_USE_CASES = Symbol('PAYMENT_USE_CASES');

export interface PaymentUseCases {
  /** Cobra una orden propia; el monto siempre sale de la orden, nunca de la solicitud. */
  createPayment(
    orderId: string,
    request: CreatePaymentRequestDto,
    user: AuthUserContext,
    context: OperationContext,
  ): Promise<PaymentDto>;

  listOrderPayments(
    orderId: string,
    user: AuthUserContext,
    context: OperationContext,
  ): Promise<PaymentDto[]>;

  getPayment(paymentId: string, user: AuthUserContext): Promise<PaymentDto>;

  refundPayment(
    paymentId: string,
    request: RefundPaymentRequestDto,
    user: AuthUserContext,
    context: OperationContext,
  ): Promise<PaymentDto>;
}
