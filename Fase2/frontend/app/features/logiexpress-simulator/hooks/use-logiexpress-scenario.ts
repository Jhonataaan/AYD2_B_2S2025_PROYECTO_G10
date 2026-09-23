'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getApiErrorMessage } from '../../../shared/http/api-error';
import {
  applyLogiExpressScenario,
  fetchLogiExpressScenario,
  resetLogiExpressSimulator,
} from '../api/logiexpress-simulator.api';
import type { SetLogiExpressScenarioInput } from '../model/logiexpress-simulator.types';

export function useLogiExpressScenario() {
  const queryClient = useQueryClient();
  const scenarioKey = ['logiexpress-simulator', 'scenario'];

  const query = useQuery({
    queryKey: scenarioKey,
    queryFn: fetchLogiExpressScenario,
  });

  const applyMutation = useMutation({
    mutationFn: (input: SetLogiExpressScenarioInput) =>
      applyLogiExpressScenario(input),
    onSuccess: (scenario) => {
      queryClient.setQueryData(scenarioKey, scenario);
      queryClient.invalidateQueries({ queryKey: ['logiexpress-simulator', 'health'] });
    },
  });

  const resetMutation = useMutation({
    mutationFn: () => resetLogiExpressSimulator(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: scenarioKey });
      queryClient.invalidateQueries({ queryKey: ['logiexpress-simulator', 'health'] });
      queryClient.invalidateQueries({ queryKey: ['logiexpress-simulator', 'shipments'] });
      queryClient.invalidateQueries({ queryKey: ['logiexpress-simulator', 'webhooks'] });
    },
  });

  return {
    scenario: query.data ?? null,
    isLoading: query.isLoading,
    error: query.error
      ? getApiErrorMessage(query.error, 'No fue posible consultar el escenario.')
      : null,
    refetchScenario: query.refetch,
    applyScenario: applyMutation.mutateAsync,
    isApplying: applyMutation.isPending,
    applyError: applyMutation.error
      ? getApiErrorMessage(
          applyMutation.error,
          'No fue posible aplicar el escenario.',
        )
      : null,
    resetSimulator: resetMutation.mutateAsync,
    isResetting: resetMutation.isPending,
    resetError: resetMutation.error
      ? getApiErrorMessage(
          resetMutation.error,
          'No fue posible reiniciar el simulador LogiExpress.',
        )
      : null,
  };
}
