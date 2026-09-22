import { apiClient } from '../../../shared/http/api-client';
import type { OrderDto } from '../../../orders/types';
import type { CreatePaymentInput, PaymentDto } from '../model/payment.types';

export async function fetchPayableOrder(orderId: string): Promise<OrderDto> {
  const { data } = await apiClient.get<OrderDto>(
    `/orders/${encodeURIComponent(orderId)}`,
  );
  return data;
}

export async function fetchOrderPayments(orderId: string): Promise<PaymentDto[]> {
  const { data } = await apiClient.get<PaymentDto[]>(
    `/orders/${encodeURIComponent(orderId)}/payments`,
  );
  return data;
}

/**
 * La Idempotency-Key identifica la operación: repetirla (doble clic, recarga o
 * corte de red) devuelve el mismo resultado sin cobrar de nuevo.
 */
export async function createPayment(
  orderId: string,
  input: CreatePaymentInput,
  idempotencyKey: string,
): Promise<PaymentDto> {
  const { data } = await apiClient.post<PaymentDto>(
    `/orders/${encodeURIComponent(orderId)}/payments`,
    input,
    { headers: { 'Idempotency-Key': idempotencyKey } },
  );
  return data;
}
