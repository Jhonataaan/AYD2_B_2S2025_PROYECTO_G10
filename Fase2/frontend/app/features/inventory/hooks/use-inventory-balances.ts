'use client';

import { useQuery } from '@tanstack/react-query';
import { getApiErrorMessage } from '../../../shared/http/api-error';
import { fetchInventoryBalances } from '../api/inventory.api';
import type { InventoryQueryFilters } from '../model/inventory.types';

export function useInventoryBalances(filters: InventoryQueryFilters) {
  const query = useQuery({
    queryKey: ['inventory', 'balances', filters],
    queryFn: () => fetchInventoryBalances(filters),
  });

  return {
    balances: query.data?.data ?? [],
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
      ? getApiErrorMessage(query.error, 'No fue posible cargar el inventario.')
      : null,
    refetch: query.refetch,
  };
}
