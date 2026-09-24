import type { Money } from '../../../orders/types';
import type { PaymentStatus } from '../../payments/model/payment.types';

export type PaymentAuditKind = 'CHARGE' | 'REFUND';
export type PaymentAuditChannel = 'WEB' | 'CALL_CENTER' | 'INTERNAL';

/** Estado final de un intento; incluye PENDING para intentos aún en curso. */
export type PaymentAuditResult = PaymentStatus | 'PENDING';

/** Un renglón de la bitácora: orden, canal, fecha y resultado, sin datos de tarjeta. */
export interface PaymentAuditEntry {
  attemptId: string;
  paymentId: string;
  orderId: string;
  orderNumber: string;
  kind: PaymentAuditKind;
  channel: PaymentAuditChannel;
  amount: Money;
  amountFormatted: string;
  result: PaymentAuditResult;
  errorCode: string | null;
  reference: string | null;
  actorId: string | null;
  correlationId: string;
  createdAt: string;
  finishedAt: string | null;
}

export interface PaymentAuditFilters {
  page: number;
  pageSize: number;
  orderId?: string;
  orderNumber?: string;
  channel?: PaymentAuditChannel;
  kind?: PaymentAuditKind;
  result?: PaymentAuditResult;
  createdFrom?: string;
  createdBefore?: string;
}

export interface PaymentAuditPage {
  items: PaymentAuditEntry[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  pageLimitReached: boolean;
}
