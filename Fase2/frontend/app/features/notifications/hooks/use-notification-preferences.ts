'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getApiErrorMessage } from '../../../shared/http/api-error';
import {
  fetchNotificationPreferences,
  updateNotificationPreferences,
} from '../api/notifications.api';
import type { NotificationPreferencesInput } from '../model/notifications.types';

const PREFERENCES_QUERY_KEY = ['notifications', 'preferences'];

export function useNotificationPreferences() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: PREFERENCES_QUERY_KEY,
    queryFn: fetchNotificationPreferences,
  });

  const mutation = useMutation({
    mutationFn: (preferences: NotificationPreferencesInput) =>
      updateNotificationPreferences(preferences),
    onSuccess: (preferences) => {
      queryClient.setQueryData(PREFERENCES_QUERY_KEY, preferences);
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
