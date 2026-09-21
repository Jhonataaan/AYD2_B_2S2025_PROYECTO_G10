import type { Money } from '../../../orders/types';

export type PaymentMethod = 'CARD' | 'BANK_TRANSFER' | 'DIGITAL_WALLET';

export type PaymentStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'UNKNOWN'
  | 'REFUND_PENDING'
  | 'REFUNDED';

/** Vista del cliente: no incluye alias de tarjeta, llaves ni datos técnicos del proveedor. */
export interface PaymentDto {
  id: string;
  orderId: string;
  method: PaymentMethod;
  status: PaymentStatus;
  amount: Money;
  amountFormatted: string;
  refundedAmount: Money;
  reference: string | null;
  failureCode: string | null;
  failureMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreatePaymentInput {
  method: PaymentMethod;
  /** Alias tokenizado de prueba (solo con CARD). Nunca el número ni el CVV. */
  paymentToken?: string;
  /** Referencia del comprobante (transferencia o billetera). */
  reference?: string;
}
