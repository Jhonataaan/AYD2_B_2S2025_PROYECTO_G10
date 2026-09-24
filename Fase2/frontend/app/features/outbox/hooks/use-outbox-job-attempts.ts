'use client';

import { useQuery } from '@tanstack/react-query';
import { fetchOutboxJobAttempts } from '../api/outbox.api';

export function useOutboxJobAttempts(jobId: string, enabled: boolean) {
  const query = useQuery({
    queryKey: ['outbox', 'jobs', jobId, 'attempts'],
    queryFn: () => fetchOutboxJobAttempts(jobId),
    enabled: enabled && jobId.length > 0,
  });

  return {
    attempts: query.data ?? [],
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    error: query.error,
    refetch: query.refetch,
  };
}
