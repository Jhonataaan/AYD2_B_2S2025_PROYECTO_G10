'use client';

import { useQuery } from '@tanstack/react-query';
import { getApiErrorMessage } from '../../../shared/http/api-error';
import {
  fetchPayklikPayment,
  fetchPayklikPayments,
} from '../api/payklik-simulator.api';

export const PAYKLIK_PAYMENTS_PAGE_SIZE = 10;

export function usePayklikPayments(page: number) {
  const query = useQuery({
    queryKey: ['payklik-simulator', 'payments', page],
    queryFn: () => fetchPayklikPayments(page, PAYKLIK_PAYMENTS_PAGE_SIZE),
    refetchInterval: 5_000,
  });

  return {
    payments: query.data?.data ?? [],
    meta: query.data?.meta ?? {
      page,
      limit: PAYKLIK_PAYMENTS_PAGE_SIZE,
      total: 0,
      totalPages: 1,
    },
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    error: query.error
      ? getApiErrorMessage(
          query.error,
          'No fue posible consultar las operaciones del simulador.',
        )
      : null,
  };
}

export function usePayklikPayment(paymentId: string | null) {
  const query = useQuery({
    queryKey: ['payklik-simulator', 'payment', paymentId],
    queryFn: () => fetchPayklikPayment(paymentId as string),
    enabled: paymentId !== null,
  });

  return {
    payment: query.data ?? null,
    isLoading: query.isLoading,
    error: query.error
      ? getApiErrorMessage(
          query.error,
          'No fue posible consultar el detalle de la operación.',
        )
      : null,
  };
}
