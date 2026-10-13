'use client';

import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useSession } from '../../auth/session/hooks/use-session';
import { runNotificationStream } from '../realtime/notification-stream.client';

/** Se monta una sola vez por pestaña; no abre otra conexión por cada tarjeta. */
export function useNotificationStream(): void {
  const queryClient = useQueryClient();
  const { user, accessToken, isAuthenticated } = useSession();
  const userId = user?.id;
  const isClient = isAuthenticated && Boolean(user?.roles.includes('CLIENT'));

  useEffect(() => {
    if (!isClient || !userId || !accessToken) return;
    const controller = new AbortController();
    let pendingRefresh: ReturnType<typeof setTimeout> | undefined;
    const refreshHistory = () => {
      if (controller.signal.aborted) return Promise.resolve();
      return queryClient.invalidateQueries({
        queryKey: ['notifications', 'history', { userId }],
        refetchType: 'active',
      });
    };
    void runNotificationStream({
      accessToken,
      signal: controller.signal,
      onEvent: (event) => {
        if (
          event === 'notifications.heartbeat' ||
          controller.signal.aborted ||
          pendingRefresh
        )
          return;
        // Agrupar cambios de los distintos canales evita ráfagas de consultas.
        pendingRefresh = setTimeout(() => {
          pendingRefresh = undefined;
          void refreshHistory().catch(() => undefined);
        }, 250);
      },
      onUnauthorized: async () => {
        await refreshHistory();
      },
    }).catch(() => undefined);

    return () => {
      controller.abort();
      clearTimeout(pendingRefresh);
    };
  }, [accessToken, isClient, queryClient, userId]);
}
