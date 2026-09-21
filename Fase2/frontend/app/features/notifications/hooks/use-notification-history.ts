'use client';

import { useQuery } from '@tanstack/react-query';
import { fetchNotificationHistory } from '../api/notifications.api';

export const NOTIFICATION_HISTORY_PAGE_SIZE = 10;

export function useNotificationHistory(page: number) {
  const query = useQuery({
    queryKey: ['notifications', 'history', page],
    queryFn: () => fetchNotificationHistory(page, NOTIFICATION_HISTORY_PAGE_SIZE),
  });

  return {
    history: query.data,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    error: query.error,
    refetch: query.refetch,
  };
}
