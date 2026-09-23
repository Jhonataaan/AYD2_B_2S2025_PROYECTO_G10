'use client';

import { useQuery } from '@tanstack/react-query';
import { getApiErrorMessage } from '../../../shared/http/api-error';
import { fetchLogiExpressShipments } from '../api/logiexpress-simulator.api';

export function useLogiExpressShipments(page = 1, limit = 10) {
  const query = useQuery({
    queryKey: ['logiexpress-simulator', 'shipments', page, limit],
    queryFn: () => fetchLogiExpressShipments(page, limit),
    refetchInterval: 10_000,
  });

  return {
    shipments: query.data?.data ?? [],
    total: query.data?.total ?? 0,
    totalPages: query.data?.totalPages ?? 1,
    page: query.data?.page ?? page,
    limit: query.data?.limit ?? limit,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    error: query.error
      ? getApiErrorMessage(query.error, 'No fue posible consultar los envíos de LogiExpress.')
      : null,
    refetchShipments: query.refetch,
  };
}
