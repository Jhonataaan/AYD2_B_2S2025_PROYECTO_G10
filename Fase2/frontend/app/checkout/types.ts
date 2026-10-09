import type { OrderDto } from '../orders/types';

export type DeliveryMethod = 'HOME_DELIVERY' | 'STORE_PICKUP';

export type CheckoutPaymentMode = 'PAYKLIK' | 'CREDIT_30_DAYS';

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

export interface CreditEligibilityResult {
  status: 'ELIGIBLE' | 'INELIGIBLE' | 'INDETERMINATE';
  policyVersion: string;
  evaluatedAt: string;
  validUntil?: string;
  publicReasonCodes: readonly string[];
}

export interface CreditApplicationResult {
  applicationId: string;
  orderId: string;
  status: 'PENDING_EVALUATION' | 'APPROVED' | 'REJECTED';
  requestedAmount: {
    amountMinor: number;
    currency: string;
  };
  repaymentPeriodDays: number;
  policyVersion?: string;
  publicReasonCodes: readonly string[];
  createdAt: string;
  decidedAt?: string;
  dueAt?: string;
}

export interface CreateCheckoutDto {
  delivery: DeliveryDetails;
  reservationId?: string;
  channel?: 'WEB' | 'CALL_CENTER';
  paymentMode?: CheckoutPaymentMode;
}

export interface CheckoutResultDto {
  order: OrderDto;
  delivery: DeliveryDetails;
  paymentRedirectUrl: string;
  outboxMessageId: string | null;
  paymentMode: CheckoutPaymentMode;
  creditApplication?: CreditApplicationResult | null;
}
