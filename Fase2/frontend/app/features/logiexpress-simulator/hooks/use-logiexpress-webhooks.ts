'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getApiErrorMessage } from '../../../shared/http/api-error';
import {
  emitLogiExpressDemoWebhook,
  fetchLogiExpressWebhooks,
} from '../api/logiexpress-simulator.api';
import type { LogiExpressShipmentStatus } from '../model/logiexpress-simulator.types';

export function useLogiExpressWebhooks(page = 1, limit = 10) {
  const queryClient = useQueryClient();
  const queryKey = ['logiexpress-simulator', 'webhooks', page, limit];

  const query = useQuery({
    queryKey,
    queryFn: () => fetchLogiExpressWebhooks(page, limit),
    refetchInterval: 10_000,
  });

  const emitMutation = useMutation({
    mutationFn: (input: {
      trackingId?: string;
      shipmentId?: string;
      status?: LogiExpressShipmentStatus;
      reason?: string;
    }) => emitLogiExpressDemoWebhook(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['logiexpress-simulator', 'webhooks'] });
      queryClient.invalidateQueries({ queryKey: ['logiexpress-simulator', 'shipments'] });
      queryClient.invalidateQueries({ queryKey: ['logiexpress-simulator', 'health'] });
    },
  });

  return {
    webhooks: query.data?.data ?? [],
    total: query.data?.total ?? 0,
    totalPages: query.data?.totalPages ?? 1,
    page: query.data?.page ?? page,
    limit: query.data?.limit ?? limit,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    error: query.error
      ? getApiErrorMessage(query.error, 'No fue posible consultar el historial de webhooks.')
      : null,
    refetchWebhooks: query.refetch,
    emitWebhook: emitMutation.mutateAsync,
    isEmitting: emitMutation.isPending,
    emitError: emitMutation.error
      ? getApiErrorMessage(emitMutation.error, 'No fue posible emitir el webhook demo.')
      : null,
  };
}
