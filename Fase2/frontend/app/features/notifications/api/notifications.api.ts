import { apiClient } from '../../../shared/http/api-client';
import type {
  NotificationHistoryPage,
  NotificationPreferences,
  NotificationPreferencesInput,
} from '../model/notifications.types';

export async function fetchNotificationHistory(
  page: number,
  limit: number,
): Promise<NotificationHistoryPage> {
  const { data } = await apiClient.get<NotificationHistoryPage>(
    '/account/notifications',
    { params: { page, limit } },
  );

  return data;
}

export async function fetchNotificationPreferences(): Promise<NotificationPreferences> {
  const { data } = await apiClient.get<NotificationPreferences>(
    '/account/notifications/preferences',
  );

  return data;
}

export async function updateNotificationPreferences(
  preferences: NotificationPreferencesInput,
): Promise<NotificationPreferences> {
  const { data } = await apiClient.put<NotificationPreferences>(
    '/account/notifications/preferences',
    preferences,
  );

  return data;
}
