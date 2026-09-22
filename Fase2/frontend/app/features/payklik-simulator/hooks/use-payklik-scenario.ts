'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getApiErrorMessage } from '../../../shared/http/api-error';
import {
  applyPayklikScenario,
  fetchPayklikScenario,
  resetPayklikSimulator,
} from '../api/payklik-simulator.api';
import type { SetPayklikScenarioInput } from '../model/payklik-simulator.types';

const SCENARIO_KEY = ['payklik-simulator', 'scenario'];

export function usePayklikScenario() {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: SCENARIO_KEY,
    queryFn: fetchPayklikScenario,
    // Mantiene visible el contador de solicitudes mientras se prueba.
    refetchInterval: 5_000,
  });

  const applyMutation = useMutation({
    mutationFn: (input: SetPayklikScenarioInput) => applyPayklikScenario(input),
    onSuccess: (scenario) => queryClient.setQueryData(SCENARIO_KEY, scenario),
  });

  const resetMutation = useMutation({
    mutationFn: resetPayklikSimulator,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: SCENARIO_KEY });
      queryClient.invalidateQueries({ queryKey: ['payklik-simulator', 'payments'] });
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
          'No fue posible guardar el escenario.',
        )
      : null,
    resetSimulator: resetMutation.mutateAsync,
    isResetting: resetMutation.isPending,
    resetError: resetMutation.error
      ? getApiErrorMessage(
          resetMutation.error,
          'No fue posible reiniciar el simulador.',
        )
      : null,
  };
}
