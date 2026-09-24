'use client';

import { useQuery } from '@tanstack/react-query';
import { fetchOutboxPanelMetrics } from '../api/outbox.api';

export function useOutboxPanelMetrics() {
  const query = useQuery({
    queryKey: ['outbox', 'metrics'],
    queryFn: fetchOutboxPanelMetrics,
  });

  return {
    metrics: query.data,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    error: query.error,
    refetch: query.refetch,
  };
}
