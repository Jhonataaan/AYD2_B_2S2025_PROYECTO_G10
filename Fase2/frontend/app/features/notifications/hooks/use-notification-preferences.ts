'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getApiErrorMessage } from '../../../shared/http/api-error';
import {
  fetchNotificationPreferences,
  updateNotificationPreferences,
} from '../api/notifications.api';
import type { NotificationPreferencesInput } from '../model/notifications.types';
import { useSession } from '../../auth/session/hooks/use-session';

export function useNotificationPreferences() {
  const queryClient = useQueryClient();
  const { user, isAuthenticated } = useSession();
  const preferencesQueryKey = [
    'notifications',
    'preferences',
    user?.id ?? null,
  ];
  const query = useQuery({
    queryKey: preferencesQueryKey,
    queryFn: fetchNotificationPreferences,
    enabled: isAuthenticated && Boolean(user?.roles.includes('CLIENT')),
  });

  const mutation = useMutation({
    onMutate: () => ({ userId: user?.id }),
    mutationFn: (preferences: NotificationPreferencesInput) =>
      updateNotificationPreferences(preferences),
    onSuccess: (preferences, _input, context) => {
      if (context?.userId) {
        queryClient.setQueryData(
          ['notifications', 'preferences', context.userId],
          preferences,
        );
      }
    },
  });

  return {
    preferences: query.data,
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
    save: mutation.mutateAsync,
    isSaving: mutation.isPending,
    saveError: mutation.error
      ? getApiErrorMessage(
          mutation.error,
          'No fue posible guardar tus preferencias.',
        )
      : null,
    isSaved: mutation.isSuccess,
    resetSave: mutation.reset,
  };
}
