'use client';

import { useQuery } from '@tanstack/react-query';
import { getApiErrorMessage } from '../../../shared/http/api-error';
import { fetchCategories } from '../api/catalog.api';

export function useCatalogCategories() {
  const query = useQuery({
    queryKey: ['catalog', 'categories'],
    queryFn: fetchCategories,
  });

  return {
    categories: query.data ?? [],
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error ? getApiErrorMessage(query.error, 'Error al cargar categorías.') : null,
    refetch: query.refetch,
  };
}
