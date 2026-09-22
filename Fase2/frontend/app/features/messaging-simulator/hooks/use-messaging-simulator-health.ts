'use client';

import { useQuery } from '@tanstack/react-query';
import { getApiErrorMessage } from '../../../shared/http/api-error';
import { fetchMessagingSimulatorHealth } from '../api/messaging-simulator.api';

export function useMessagingSimulatorHealth() {
  const query = useQuery({
    queryKey: ['messaging-simulator', 'health'],
    queryFn: fetchMessagingSimulatorHealth,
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
