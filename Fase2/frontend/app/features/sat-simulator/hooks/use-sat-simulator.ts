'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getApiErrorMessage } from '../../../shared/http/api-error';
import { satSimulatorApi, type SatScenarioType } from '../sat-simulator.api';

export function useSatSimulator() {
    const queryClient = useQueryClient();

    const healthQuery = useQuery({
        queryKey: ['sat-simulator', 'health'],
        queryFn: () => satSimulatorApi.getHealth(),
        refetchInterval: 10_000,
    });

    const scenarioQuery = useQuery({
        queryKey: ['sat-simulator', 'scenario'],
        queryFn: () => satSimulatorApi.getScenario(),
    });

    const invoicesQuery = useQuery({
        queryKey: ['sat-simulator', 'invoices'],
        queryFn: () => satSimulatorApi.listInvoices(),
        refetchInterval: 5_000,
    });

    const applyScenarioMutation = useMutation({
        mutationFn: ({
        scenario,
        failFirstNCount,
        }: {
        scenario: SatScenarioType;
        failFirstNCount?: number;
        }) => satSimulatorApi.setScenario(scenario, failFirstNCount),
        onSuccess: (data) => {
        queryClient.setQueryData(['sat-simulator', 'scenario'], data);
        queryClient.invalidateQueries({ queryKey: ['sat-simulator', 'health'] });
        },
    });

    const resetMutation = useMutation({
        mutationFn: () => satSimulatorApi.reset(),
        onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ['sat-simulator', 'scenario'] });
        queryClient.invalidateQueries({ queryKey: ['sat-simulator', 'health'] });
        queryClient.invalidateQueries({ queryKey: ['sat-simulator', 'invoices'] });
        },
    });

    return {
        health: healthQuery.data ?? null,
        isHealthLoading: healthQuery.isLoading,
        scenario: scenarioQuery.data ?? null,
        isScenarioLoading: scenarioQuery.isLoading,
        invoices: invoicesQuery.data ?? [],
        isInvoicesLoading: invoicesQuery.isLoading,
        refetchAll: () => {
        healthQuery.refetch();
        scenarioQuery.refetch();
        invoicesQuery.refetch();
        },
        applyScenario: applyScenarioMutation.mutateAsync,
        isApplying: applyScenarioMutation.isPending,
        applyError: applyScenarioMutation.error
        ? getApiErrorMessage(applyScenarioMutation.error, 'No fue posible aplicar el escenario.')
        : null,
        reset: resetMutation.mutateAsync,
        isResetting: resetMutation.isPending,
        resetError: resetMutation.error
        ? getApiErrorMessage(resetMutation.error, 'No fue posible reiniciar el simulador.')
        : null,
    };
}