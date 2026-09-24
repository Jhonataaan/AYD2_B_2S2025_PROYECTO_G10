'use client';

import { useQuery } from '@tanstack/react-query';
import { getApiErrorMessage } from '../../../shared/http/api-error';
import { fetchSkuAvailability } from '../api/inventory.api';

export function useSkuAvailability(sku: string | undefined) {
  const query = useQuery({
    queryKey: ['inventory', 'availability', sku],
    queryFn: () => fetchSkuAvailability(sku!),
    enabled: Boolean(sku),
  });

  return {
    availability: query.data ?? null,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isError: query.isError,
    error: query.error
      ? getApiErrorMessage(
          query.error,
          'No fue posible consultar la disponibilidad.',
        )
      : null,
    refetch: query.refetch,
  };
}
