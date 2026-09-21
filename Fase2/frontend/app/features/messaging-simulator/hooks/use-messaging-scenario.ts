'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getApiErrorMessage } from '../../../shared/http/api-error';
import {
  applyMessagingScenario,
  fetchMessagingScenario,
  resetMessagingChannel,
} from '../api/messaging-simulator.api';
import type {
  MessagingChannel,
  SetMessagingScenarioInput,
} from '../model/messaging-simulator.types';

export function useMessagingScenario(channel: MessagingChannel) {
  const queryClient = useQueryClient();
  const scenarioKey = ['messaging-simulator', 'scenario', channel];

  const query = useQuery({
    queryKey: scenarioKey,
    queryFn: () => fetchMessagingScenario(channel),
  });

  const applyMutation = useMutation({
    mutationFn: (input: SetMessagingScenarioInput) =>
      applyMessagingScenario(channel, input),
    onSuccess: (scenario) => queryClient.setQueryData(scenarioKey, scenario),
  });

  const resetMutation = useMutation({
    mutationFn: () => resetMessagingChannel(channel),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: scenarioKey });
      queryClient.invalidateQueries({
        queryKey: ['messaging-simulator', 'messages'],
      });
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
    resetChannel: resetMutation.mutateAsync,
    isResetting: resetMutation.isPending,
    resetError: resetMutation.error
      ? getApiErrorMessage(
          resetMutation.error,
          'No fue posible reiniciar el canal.',
        )
      : null,
  };
}
