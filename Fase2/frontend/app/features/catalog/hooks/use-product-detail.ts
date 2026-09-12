'use client';

import { useQuery } from '@tanstack/react-query';
import { getApiErrorMessage } from '../../../shared/http/api-error';
import { fetchProductById } from '../api/catalog.api';

export function useProductDetail(productId: string | undefined) {
  const query = useQuery({
    queryKey: ['catalog', 'product', productId],
    queryFn: () => fetchProductById(productId!),
    enabled: Boolean(productId),
  });

  return {
    product: query.data ?? null,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isError: query.isError,
    error: query.error ? getApiErrorMessage(query.error, 'Producto no encontrado.') : null,
    refetch: query.refetch,
  };
}
