import type { OrderDto } from './order.contracts.js';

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

export interface CreateCheckoutDto {
  delivery: DeliveryDetailsDto;
  reservationId?: string;
  channel?: 'WEB' | 'CALL_CENTER';
}

export interface CheckoutResultDto {
  order: OrderDto;
  delivery: DeliveryDetailsDto;
  paymentRedirectUrl: string;
  outboxMessageId: string;
}
