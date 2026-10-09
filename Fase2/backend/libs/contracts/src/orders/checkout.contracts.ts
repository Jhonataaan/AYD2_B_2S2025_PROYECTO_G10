import type { Money } from '../common/operation-context.js';
import type { OrderDto } from './order.contracts.js';
import type { CreditApplicationResultV1 } from '../credit/credit-application.contracts.js';

export const ORDER_PLACED_JOB_TYPE = 'orders.order-placed.v1';

export interface OrderPlacedJobPayload extends Record<string, unknown> {
  orderId: string;
  orderNumber: string;
  occurredAt: string;
  total: Money;
}

export type DeliveryMethod = 'HOME_DELIVERY' | 'STORE_PICKUP';

export interface DeliveryDetailsDto {
  method: DeliveryMethod;
  recipientName?: string;
  phone?: string;
  addressLine?: string;
  city?: string;
  department?: string;
  storeLocationId?: string;
  notes?: string;
}

export type CheckoutPaymentMode = 'PAYKLIK' | 'CREDIT_30_DAYS';

export interface CreateCheckoutDto {
  delivery: DeliveryDetailsDto;
  reservationId?: string;
  channel?: 'WEB' | 'CALL_CENTER';
  paymentMode?: CheckoutPaymentMode;
}

export interface CheckoutResultDto {
  order: OrderDto;
  delivery: DeliveryDetailsDto;
  paymentRedirectUrl: string;
  outboxMessageId: string | null;
  paymentMode: CheckoutPaymentMode;
  creditApplication?: CreditApplicationResultV1 | null;
}
