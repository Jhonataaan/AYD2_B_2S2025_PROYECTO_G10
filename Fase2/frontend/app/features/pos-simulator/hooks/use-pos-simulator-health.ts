'use client';

import { useQuery } from '@tanstack/react-query';
import { fetchPosSimulatorHealth } from '../api/pos-simulator.api';

export function usePosSimulatorHealth() {
  const query = useQuery({
    queryKey: ['pos-simulator', 'health'],
    queryFn: fetchPosSimulatorHealth,
    refetchInterval: 10_000,
  });

  return {
    health: query.data ?? null,
    isLoading: query.isLoading,
  };
}
