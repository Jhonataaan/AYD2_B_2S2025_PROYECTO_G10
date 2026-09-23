'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getApiErrorMessage } from '../../../shared/http/api-error';
import { erpSimulatorApi, type ErpScenarioType } from '../erp-simulator.api';

export function useErpSimulator() {
  const queryClient = useQueryClient();

  const healthQuery = useQuery({
    queryKey: ['erp-simulator', 'health'],
    queryFn: () => erpSimulatorApi.getHealth(),
    refetchInterval: 10_000,
  });

  const scenarioQuery = useQuery({
    queryKey: ['erp-simulator', 'scenario'],
    queryFn: () => erpSimulatorApi.getScenario(),
  });

  const importsQuery = useQuery({
    queryKey: ['erp-simulator', 'imports'],
    queryFn: () => erpSimulatorApi.listImports(),
    refetchInterval: 5_000,
  });

  const applyScenarioMutation = useMutation({
    mutationFn: ({
      scenario,
      failFirstNCount,
    }: {
      scenario: ErpScenarioType;
      failFirstNCount?: number;
    }) => erpSimulatorApi.setScenario(scenario, failFirstNCount),
    onSuccess: (data) => {
      queryClient.setQueryData(['erp-simulator', 'scenario'], data);
      queryClient.invalidateQueries({ queryKey: ['erp-simulator', 'health'] });
    },
  });

  const resetMutation = useMutation({
    mutationFn: () => erpSimulatorApi.reset(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['erp-simulator'] });
    },
  });

  const refetchAll = () => {
    healthQuery.refetch();
    scenarioQuery.refetch();
    importsQuery.refetch();
  };

  return {
    health: healthQuery.data,
    isHealthLoading: healthQuery.isLoading,
    healthError: healthQuery.error ? getApiErrorMessage(healthQuery.error) : null,

    scenario: scenarioQuery.data,
    isScenarioLoading: scenarioQuery.isLoading,
    scenarioError: scenarioQuery.error ? getApiErrorMessage(scenarioQuery.error) : null,

    imports: importsQuery.data ?? [],
    isImportsLoading: importsQuery.isLoading,
    importsError: importsQuery.error ? getApiErrorMessage(importsQuery.error) : null,

    applyScenario: applyScenarioMutation.mutateAsync,
    isApplying: applyScenarioMutation.isPending,
    applyError: applyScenarioMutation.error
      ? getApiErrorMessage(applyScenarioMutation.error)
      : null,

    reset: resetMutation.mutateAsync,
    isResetting: resetMutation.isPending,
    resetError: resetMutation.error ? getApiErrorMessage(resetMutation.error) : null,

    refetchAll,
  };
}
