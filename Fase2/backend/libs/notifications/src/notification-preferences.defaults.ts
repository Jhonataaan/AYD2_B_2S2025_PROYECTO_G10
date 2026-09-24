import type { NotificationChannelName } from '@sgo/contracts';

export const DEFAULT_NOTIFICATION_PREFERENCES: Record<
  NotificationChannelName,
  boolean
> = {
  EMAIL: true,
  SMS: false,
  PUSH: false,
};
