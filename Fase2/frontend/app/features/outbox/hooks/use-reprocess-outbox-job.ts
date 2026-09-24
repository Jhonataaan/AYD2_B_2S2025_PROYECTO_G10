'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import { getApiErrorMessage } from '../../../shared/http/api-error';
import { reprocessOutboxJob } from '../api/outbox.api';

export function useReprocessOutboxJob(jobId: string) {
  const queryClient = useQueryClient();
  const idempotencyKey = useRef<string | null>(null);

  const mutation = useMutation({
    mutationFn: (key: string) => reprocessOutboxJob(jobId, key),
    onSuccess: async () => {
      idempotencyKey.current = null;
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ['outbox', 'jobs', jobId, 'detail'],
        }),
        queryClient.invalidateQueries({
          queryKey: ['outbox', 'jobs', jobId, 'attempts'],
        }),
        queryClient.invalidateQueries({ queryKey: ['outbox', 'jobs'] }),
        queryClient.invalidateQueries({ queryKey: ['outbox', 'metrics'] }),
      ]);
    },
  });

  function reprocess() {
    idempotencyKey.current ??= globalThis.crypto.randomUUID();
    return mutation.mutateAsync(idempotencyKey.current);
  }

  return {
    reprocess,
    isSubmitting: mutation.isPending,
    error: mutation.error
      ? getApiErrorMessage(
          mutation.error,
          'No fue posible reencolar el trabajo Outbox.',
        )
      : null,
    resetError: mutation.reset,
  };
}
