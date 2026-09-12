'use client';

import { useQuery } from '@tanstack/react-query';
import { getApiErrorMessage } from '../../../shared/http/api-error';
import { fetchProducts } from '../api/catalog.api';
import type { CatalogQueryFilters } from '../model/catalog.types';

export function useCatalogProducts(filters: CatalogQueryFilters) {
  const query = useQuery({
    queryKey: ['catalog', 'products', filters],
    queryFn: () => fetchProducts(filters),
  });

  return {
    products: query.data?.data ?? [],
    meta: query.data?.meta ?? { page: filters.page || 1, limit: filters.limit || 12, total: 0, totalPages: 1 },
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isError: query.isError,
    error: query.error ? getApiErrorMessage(query.error, 'Error al cargar productos.') : null,
    refetch: query.refetch,
  };
}
