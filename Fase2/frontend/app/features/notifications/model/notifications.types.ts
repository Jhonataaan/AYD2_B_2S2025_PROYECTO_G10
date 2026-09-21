export const NOTIFICATION_CHANNELS = ['EMAIL', 'SMS', 'PUSH'] as const;

export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export const NOTIFICATION_DELIVERY_STATUSES = [
  'PENDING',
  'SENT',
  'FAILED',
] as const;

export type NotificationDeliveryStatus =
  (typeof NOTIFICATION_DELIVERY_STATUSES)[number];

export interface NotificationHistoryFilters {
  orderId?: string;
  channel?: NotificationChannel;
  status?: NotificationDeliveryStatus;
}

export interface NotificationPreferences {
  email: boolean;
  sms: boolean;
  push: boolean;
  updatedAt: string | null;
}

export type NotificationPreferencesInput = Omit<
  NotificationPreferences,
  'updatedAt'
>;

export interface NotificationHistoryItem {
  id: string;
  orderId?: string;
  eventType: string;
  channel: NotificationChannel;
  status: NotificationDeliveryStatus;
  payloadVersion: number;
  attemptCount: number;
  sanitizedErrorCode?: string;
  createdAt: string;
  updatedAt: string;
  sentAt?: string;
}

export interface NotificationHistoryPage {
  items: NotificationHistoryItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
