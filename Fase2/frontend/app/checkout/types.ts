import type { OrderDto } from '../orders/types';

export type DeliveryMethod = 'HOME_DELIVERY' | 'STORE_PICKUP';

export interface DeliveryDetails {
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
  delivery: DeliveryDetails;
  reservationId?: string;
  channel?: 'WEB' | 'CALL_CENTER';
}

export interface CheckoutResultDto {
  order: OrderDto;
  delivery: DeliveryDetails;
  paymentRedirectUrl: string;
  outboxMessageId: string | null;
}
