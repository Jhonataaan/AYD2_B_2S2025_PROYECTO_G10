'use client';

import { useQuery } from '@tanstack/react-query';
import { fetchOutboxJobs } from '../api/outbox.api';
import type { OutboxJobsFilters } from '../model/outbox.types';

export function useOutboxJobs(filters: OutboxJobsFilters) {
  const query = useQuery({
    queryKey: ['outbox', 'jobs', filters],
    queryFn: () => fetchOutboxJobs(filters),
  });

  return {
    jobs: query.data?.items ?? [],
    meta: query.data
      ? {
          page: query.data.page,
          pageSize: query.data.pageSize,
          totalItems: query.data.totalItems,
          totalPages: query.data.totalPages,
          pageLimitReached: query.data.pageLimitReached,
        }
      : {
          page: filters.page,
          pageSize: filters.pageSize,
          totalItems: 0,
          totalPages: 1,
          pageLimitReached: false,
        },
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    error: query.error,
    refetch: query.refetch,
  };
}
