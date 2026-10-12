/** Señal efímera: el identificador no sustituye al historial ni a su autorización. */
export const NOTIFICATION_HISTORY_SIGNAL_CHANNEL =
  'sgo_notification_history_changed';

export const NOTIFICATION_STREAM_EVENTS = {
  changed: 'notifications.changed',
  resync: 'notifications.resync',
  heartbeat: 'notifications.heartbeat',
} as const;
