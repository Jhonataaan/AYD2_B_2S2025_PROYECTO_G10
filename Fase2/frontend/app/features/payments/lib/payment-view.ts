import type { OrderDto } from '../../../orders/types';
import type { PaymentDto, PaymentStatus } from '../model/payment.types';

/**
 * Qué debe mostrar la pantalla de pago según el estado persistido de la orden y
 * de su pago más reciente. Es lo que hace que el estado sobreviva a un refresh.
 */
export type PaymentView =
  | { kind: 'PAYABLE'; lastRejected: PaymentDto | null }
  | { kind: 'PROCESSING'; payment: PaymentDto }
  | { kind: 'VERIFYING'; payment: PaymentDto }
  | { kind: 'APPROVED'; payment: PaymentDto | null }
  | { kind: 'CREDIT_EVALUATION'; orderId: string }
  | { kind: 'NOT_PAYABLE'; reason: string };

export function derivePaymentView(
  order: OrderDto,
  payments: PaymentDto[],
): PaymentView {
  // Los pagos llegan del más reciente al más antiguo.
  const latest = payments[0] ?? null;

  if (latest?.status === 'APPROVED' || latest?.status === 'REFUND_PENDING') {
    return { kind: 'APPROVED', payment: latest };
  }
  if (latest?.status === 'UNKNOWN') return { kind: 'VERIFYING', payment: latest };
  if (latest?.status === 'PENDING') return { kind: 'PROCESSING', payment: latest };

  if (order.status === 'CREDIT_PENDING') {
    return { kind: 'CREDIT_EVALUATION', orderId: order.id };
  }

  if (order.status === 'PENDING_PAYMENT') {
    return {
      kind: 'PAYABLE',
      lastRejected: latest?.status === 'REJECTED' ? latest : null,
    };
  }
  if (order.status === 'CANCELED' || order.status === 'REFUNDED') {
    return { kind: 'NOT_PAYABLE', reason: 'La orden fue cancelada o reembolsada.' };
  }
  // Cualquier otro estado posterior implica que la orden ya fue pagada.
  return { kind: 'APPROVED', payment: latest };
}

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  PENDING: 'Pendiente',
  APPROVED: 'Aprobado',
  REJECTED: 'Rechazado',
  UNKNOWN: 'En verificación',
  REFUND_PENDING: 'Reembolso en proceso',
  REFUNDED: 'Reembolsado',
};

/** Alias de tarjetas ficticias de prueba: la interfaz nunca captura PAN ni CVV. */
export const TEST_CARDS = [
  { alias: 'tok_demo_visa', label: 'Visa (tarjeta de prueba)' },
  { alias: 'tok_demo_mastercard', label: 'Mastercard (tarjeta de prueba)' },
  { alias: 'tok_demo_debit', label: 'Débito (tarjeta de prueba)' },
] as const;

/** UUID v4 con respaldo para navegadores sin `crypto.randomUUID` (contextos no seguros). */
export function createOperationKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
