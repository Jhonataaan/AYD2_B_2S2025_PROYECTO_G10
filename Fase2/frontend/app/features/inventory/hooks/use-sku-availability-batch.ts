'use client';

import { useQueries } from '@tanstack/react-query';
import { fetchSkuAvailability } from '../api/inventory.api';
import type { SkuAvailability } from '../model/inventory.types';

/**
 * Versión en lote de useSkuAvailability, para listas de tamaño variable
 * (ej. los ítems de un carrito) sin violar las reglas de hooks: useQueries
 * es una única llamada de hook que internamente administra N queries.
 * Comparte cache (mismo queryKey) con useSkuAvailability.
 */
export function useSkuAvailabilityBatch(skuIds: string[]) {
  const results = useQueries({
    queries: skuIds.map((skuId) => ({
      queryKey: ['inventory', 'availability', skuId],
      queryFn: () => fetchSkuAvailability(skuId),
      enabled: Boolean(skuId),
    })),
  });

  return skuIds.map((skuId, index) => ({
    skuId,
    availability: (results[index]?.data as SkuAvailability | undefined) ?? null,
    isLoading: results[index]?.isLoading ?? false,
  }));
}
