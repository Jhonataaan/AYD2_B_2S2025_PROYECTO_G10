'use client';

import { useQuery } from '@tanstack/react-query';
import { fetchNotificationHistory } from '../api/notifications.api';
import type { NotificationHistoryFilters } from '../model/notifications.types';

export const NOTIFICATION_HISTORY_PAGE_SIZE = 10;

export function useNotificationHistory(
  page: number,
  filters: NotificationHistoryFilters = {},
) {
  const query = useQuery({
    queryKey: [
      'notifications',
      'history',
      {
        page,
        orderId: filters.orderId ?? null,
        channel: filters.channel ?? null,
        status: filters.status ?? null,
      },
    ],
    queryFn: () =>
      fetchNotificationHistory(page, NOTIFICATION_HISTORY_PAGE_SIZE, filters),
  });

  return {
    history: query.data,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    error: query.error,
    refetch: query.refetch,
  };
}
