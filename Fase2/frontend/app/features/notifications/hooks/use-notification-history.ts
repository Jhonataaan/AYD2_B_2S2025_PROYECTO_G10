'use client';

import { useQuery } from '@tanstack/react-query';
import { fetchNotificationHistory } from '../api/notifications.api';

export const NOTIFICATION_HISTORY_PAGE_SIZE = 10;

export function useNotificationHistory(page: number, orderId?: string) {
  const query = useQuery({
    queryKey: ['notifications', 'history', { page, orderId: orderId ?? null }],
    queryFn: () =>
      fetchNotificationHistory(page, NOTIFICATION_HISTORY_PAGE_SIZE, orderId),
  });

  return {
    history: query.data,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    error: query.error,
    refetch: query.refetch,
  };
}
