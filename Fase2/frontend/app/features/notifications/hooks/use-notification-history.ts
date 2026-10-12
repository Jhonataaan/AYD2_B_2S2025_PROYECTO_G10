'use client';

import { useQuery } from '@tanstack/react-query';
import { fetchNotificationHistory } from '../api/notifications.api';
import type { NotificationHistoryFilters } from '../model/notifications.types';
import { useSession } from '../../auth/session/hooks/use-session';

export const NOTIFICATION_HISTORY_PAGE_SIZE = 10;

export function useNotificationHistory(
  page: number,
  filters: NotificationHistoryFilters = {},
) {
  const { user, isAuthenticated } = useSession();
  const query = useQuery({
    queryKey: [
      'notifications',
      'history',
      {
        userId: user?.id ?? null,
        page,
        orderId: filters.orderId ?? null,
        channel: filters.channel ?? null,
        status: filters.status ?? null,
      },
    ],
    queryFn: () =>
      fetchNotificationHistory(page, NOTIFICATION_HISTORY_PAGE_SIZE, filters),
    enabled: isAuthenticated && Boolean(user?.roles.includes('CLIENT')),
    // Respaldo del historial si el canal en vivo cae; no reemplaza la entrega Outbox.
    refetchOnWindowFocus: true,
    refetchInterval: 60_000,
  });

  return {
    history: query.data,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    error: query.error,
    refetch: query.refetch,
  };
}
