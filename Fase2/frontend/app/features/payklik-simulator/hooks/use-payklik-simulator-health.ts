'use client';

import { useQuery } from '@tanstack/react-query';
import { getApiErrorMessage } from '../../../shared/http/api-error';
import { fetchPayklikSimulatorHealth } from '../api/payklik-simulator.api';

export function usePayklikSimulatorHealth() {
  const query = useQuery({
    queryKey: ['payklik-simulator', 'health'],
    queryFn: fetchPayklikSimulatorHealth,
    refetchInterval: 10_000,
  });

  return {
    health: query.data ?? null,
    isLoading: query.isLoading,
    error: query.error
      ? getApiErrorMessage(
          query.error,
          'No fue posible consultar la salud del simulador.',
        )
      : null,
  };
}
