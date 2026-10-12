export const ERP_SALE_REGISTRATION_JOB_TYPE =
  'erp.customer-sale-registration.v1';

export interface ErpSaleRegistrationJobPayload extends Record<string, unknown> {
  orderId: string;
  customerId: string;
  amountMinor: number;
  currency: string;
  occurredAt: string;
}

export interface ErpSaleRegistrationRequest {
  orderId: string;
  amountMinor: number;
  currency: string;
  occurredAt: string;
}

export interface ErpSaleRegistrationResponse {
  customerId: string;
  orderId: string;
  duplicate: boolean;
}
