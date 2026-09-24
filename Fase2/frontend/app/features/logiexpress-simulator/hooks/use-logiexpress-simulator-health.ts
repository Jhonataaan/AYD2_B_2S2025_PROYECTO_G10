'use client';

import { useQuery } from '@tanstack/react-query';
import { getApiErrorMessage } from '../../../shared/http/api-error';
import { fetchLogiExpressSimulatorHealth } from '../api/logiexpress-simulator.api';

export function useLogiExpressSimulatorHealth() {
  const query = useQuery({
    queryKey: ['logiexpress-simulator', 'health'],
    queryFn: fetchLogiExpressSimulatorHealth,
    refetchInterval: 10_000,
  });

  return {
    health: query.data ?? null,
    isLoading: query.isLoading,
    error: query.error
      ? getApiErrorMessage(query.error, 'No fue posible consultar la salud del simulador LogiExpress.')
      : null,
    refetchHealth: query.refetch,
  };
}
