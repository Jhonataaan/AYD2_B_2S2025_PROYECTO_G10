'use client';

import { useQuery } from '@tanstack/react-query';
import { getApiErrorMessage } from '../../../shared/http/api-error';
import { fetchPosDeliveries } from '../api/pos-deliveries.api';
import type { PosDeliveriesQueryFilters } from '../model/pos-delivery.types';

const POLL_INTERVAL_MS = 10_000;

export function usePosDeliveries(filters: PosDeliveriesQueryFilters) {
  const query = useQuery({
    queryKey: ['pos-deliveries', 'list', filters],
    queryFn: () => fetchPosDeliveries(filters),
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
      ? getApiErrorMessage(query.error, 'No fue posible cargar las entregas POS.')
      : null,
    refetch: query.refetch,
  };
}
