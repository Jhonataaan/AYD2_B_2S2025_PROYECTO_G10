'use client';

import { useQuery } from '@tanstack/react-query';
import { getApiErrorMessage } from '../../../shared/http/api-error';
import { fetchReconciliationOverview } from '../api/payment-reconciliation.api';

export const reconciliationKeys = {
  overview: ['payment-reconciliation', 'overview'] as const,
};

/** El worker concilia en segundo plano: el panel se actualiza solo cada 15 s. */
export function useReconciliationOverview() {
  const query = useQuery({
    queryKey: reconciliationKeys.overview,
    queryFn: fetchReconciliationOverview,
    refetchInterval: 15_000,
  });

  return {
    overview: query.data,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    error: query.error
      ? getApiErrorMessage(
          query.error,
          'No fue posible cargar la conciliación de pagos.',
        )
      : null,
    refetch: query.refetch,
  };
}
