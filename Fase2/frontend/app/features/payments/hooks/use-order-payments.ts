'use client';

import { useQuery } from '@tanstack/react-query';
import { getApiErrorMessage } from '../../../shared/http/api-error';
import { fetchOrderPayments, fetchPayableOrder } from '../api/payments.api';
import type { PaymentDto } from '../model/payment.types';

export const paymentKeys = {
  order: (orderId: string) => ['payments', 'order', orderId] as const,
  payments: (orderId: string) => ['payments', 'list', orderId] as const,
};

export function usePayableOrder(orderId: string, enabled = true) {
  const query = useQuery({
    queryKey: paymentKeys.order(orderId),
    queryFn: () => fetchPayableOrder(orderId),
    enabled,
  });

  return {
    order: query.data ?? null,
    isLoading: query.isLoading,
    error: query.error
      ? getApiErrorMessage(query.error, 'No fue posible cargar la orden.')
      : null,
    refetchOrder: query.refetch,
  };
}

export function useOrderPayments(orderId: string, enabled = true) {
  const query = useQuery({
    queryKey: paymentKeys.payments(orderId),
    queryFn: () => fetchOrderPayments(orderId),
    enabled,
    // Un cobro con tarjeta en curso se resuelve en segundos: se consulta hasta que termine.
    refetchInterval: (current) => {
      const latest: PaymentDto | undefined = current.state.data?.[0];
      return latest?.status === 'PENDING' && latest.method === 'CARD' ? 2_000 : false;
    },
  });

  return {
    payments: query.data ?? [],
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    error: query.error
      ? getApiErrorMessage(query.error, 'No fue posible consultar los pagos.')
      : null,
    refetchPayments: query.refetch,
  };
}
