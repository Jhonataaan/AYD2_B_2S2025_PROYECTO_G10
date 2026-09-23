'use client';

import { useQuery } from '@tanstack/react-query';
import { getApiErrorMessage } from '../../../shared/http/api-error';
import { fetchPaymentAuditLog } from '../api/payment-audit.api';
import type { PaymentAuditFilters } from '../model/payment-audit.types';

export function usePaymentAuditLog(filters: PaymentAuditFilters) {
  const query = useQuery({
    queryKey: ['payment-audit', 'log', filters],
    queryFn: () => fetchPaymentAuditLog(filters),
  });

  return {
    entries: query.data?.items ?? [],
    meta: query.data
      ? {
          page: query.data.page,
          pageSize: query.data.pageSize,
          totalItems: query.data.totalItems,
          totalPages: query.data.totalPages,
          pageLimitReached: query.data.pageLimitReached,
        }
      : {
          page: filters.page,
          pageSize: filters.pageSize,
          totalItems: 0,
          totalPages: 1,
          pageLimitReached: false,
        },
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    error: query.error
      ? getApiErrorMessage(
          query.error,
          'No fue posible cargar la auditoría de pagos.',
        )
      : null,
    refetch: query.refetch,
  };
}
