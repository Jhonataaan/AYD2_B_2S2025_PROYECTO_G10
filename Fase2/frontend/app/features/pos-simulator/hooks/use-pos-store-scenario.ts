'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getApiErrorMessage } from '../../../shared/http/api-error';
import {
  applyPosStoreScenario,
  fetchPosStoreScenario,
  resetPosStore,
} from '../api/pos-simulator.api';
import type { SetPosScenarioInput } from '../model/pos-simulator.types';

export function usePosStoreScenario(storeId: string) {
  const queryClient = useQueryClient();
  const scenarioKey = ['pos-simulator', 'scenario', storeId];

  const query = useQuery({
    queryKey: scenarioKey,
    queryFn: () => fetchPosStoreScenario(storeId),
  });

  const applyMutation = useMutation({
    mutationFn: (input: SetPosScenarioInput) =>
      applyPosStoreScenario(storeId, input),
    onSuccess: (scenario) => queryClient.setQueryData(scenarioKey, scenario),
  });

  const resetMutation = useMutation({
    mutationFn: () => resetPosStore(storeId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: scenarioKey });
      queryClient.invalidateQueries({
        queryKey: ['pos-simulator', 'events', storeId],
      });
    },
  });

  return {
    scenario: query.data ?? null,
    isLoading: query.isLoading,
    error: query.error
      ? getApiErrorMessage(query.error, 'No fue posible consultar el escenario.')
      : null,
    applyScenario: applyMutation.mutateAsync,
    isApplying: applyMutation.isPending,
    applyError: applyMutation.error
      ? getApiErrorMessage(
          applyMutation.error,
          'No fue posible aplicar el escenario.',
        )
      : null,
    resetStore: resetMutation.mutateAsync,
    isResetting: resetMutation.isPending,
  };
}
