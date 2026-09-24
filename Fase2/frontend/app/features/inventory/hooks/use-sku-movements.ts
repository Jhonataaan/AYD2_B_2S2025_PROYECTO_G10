'use client';

import { useQuery } from '@tanstack/react-query';
import { getApiErrorMessage } from '../../../shared/http/api-error';
import { fetchSkuMovements } from '../api/inventory.api';

export function useSkuMovements(
  sku: string | undefined,
  page: number,
  limit = 10,
) {
  const query = useQuery({
    queryKey: ['inventory', 'movements', sku, page, limit],
    queryFn: () => fetchSkuMovements(sku!, page, limit),
    enabled: Boolean(sku),
  });

  return {
    movements: query.data?.data ?? [],
    meta: query.data?.meta ?? { page, limit, total: 0, totalPages: 1 },
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    error: query.error
      ? getApiErrorMessage(
          query.error,
          'No fue posible cargar el historial de movimientos.',
        )
      : null,
  };
}
