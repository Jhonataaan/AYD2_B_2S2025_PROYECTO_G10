'use client';

import { useQuery } from '@tanstack/react-query';
import { getApiErrorMessage } from '../../../shared/http/api-error';
import { fetchPosDeliveriesForStore } from '../api/pos-deliveries.api';
import type { PosDeliveriesQueryFilters } from '../model/pos-delivery.types';

const POLL_INTERVAL_MS = 10_000;

export function usePosDeliveriesForStore(
  storeId: string,
  filters: PosDeliveriesQueryFilters,
) {
  const query = useQuery({
    queryKey: ['pos-deliveries', 'store', storeId, filters],
    queryFn: () => fetchPosDeliveriesForStore(storeId, filters),
    enabled: Boolean(storeId),
    refetchInterval: POLL_INTERVAL_MS,
  });

  return {
    deliveries: query.data?.data ?? [],
    meta: query.data?.meta ?? {
      page: filters.page || 1,
      limit: filters.limit || 20,
      total: 0,
      totalPages: 1,
    },
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isError: query.isError,
    error: query.error
      ? getApiErrorMessage(query.error, 'No fue posible cargar las entregas de la tienda.')
      : null,
    refetch: query.refetch,
  };
}
