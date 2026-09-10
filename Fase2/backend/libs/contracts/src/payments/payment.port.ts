import type { Money, OperationContext } from '../common/operation-context.js';

export const PAYMENT_PORT = Symbol('PAYMENT_PORT');

export type PaymentMethod = 'CARD' | 'BANK_TRANSFER' | 'DIGITAL_WALLET';

export interface PaymentRequest {
  orderId: string;
  amount: Money;
  method: PaymentMethod;
  paymentToken: string;
}

export interface PaymentResult {
  externalTransactionId: string;
  status: 'APPROVED' | 'DECLINED' | 'PENDING';
  reason?: string;
}

export interface PaymentPort {
  authorize(
    request: PaymentRequest,
    context: OperationContext,
  ): Promise<PaymentResult>;
  refund(
    externalTransactionId: string,
    amount: Money,
    context: OperationContext,
  ): Promise<PaymentResult>;
}
