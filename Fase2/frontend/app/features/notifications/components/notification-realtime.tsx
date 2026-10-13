'use client';

import { useNotificationStream } from '../hooks/use-notification-stream';

export function NotificationRealtime() {
  useNotificationStream();
  return null;
}
