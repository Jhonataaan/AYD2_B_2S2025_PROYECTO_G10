'use client';

import { useQuery } from '@tanstack/react-query';
import { fetchOutboxJobDetail } from '../api/outbox.api';

export function useOutboxJobDetail(jobId: string) {
  const query = useQuery({
    queryKey: ['outbox', 'jobs', jobId, 'detail'],
    queryFn: () => fetchOutboxJobDetail(jobId),
    enabled: jobId.length > 0,
  });

  return {
    job: query.data,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    error: query.error,
    refetch: query.refetch,
  };
}
