import type { OperationContext } from '../common/operation-context.js';
import type { NotificationChannelName } from './notification.contracts.js';

export const NOTIFICATION_PORT = Symbol('NOTIFICATION_PORT');
export const ORDER_STATUS_NOTIFICATION_JOB_TYPE =
  'notifications.order-status.v1';
export const INCIDENT_STATUS_NOTIFICATION_JOB_TYPE =
  'notifications.incident-status.v1';
export const SHIPMENT_INCIDENT_NOTIFICATION_JOB_TYPE =
  'notifications.shipment-incident.v1';
export const PAYMENT_STATUS_NOTIFICATION_JOB_TYPE =
  'notifications.payment-status.v1';

export type NotificationChannel = NotificationChannelName;

export interface NotificationMessage {
  /** Destino ya resuelto a partir de las preferencias del destinatario. */
  recipient: string;
  channel: NotificationChannel;
  template: string;
  variables: Record<string, string>;
}

export interface NotificationDeliveryContext extends OperationContext {
  idempotencyKey: string;
  signal?: AbortSignal;
}

export interface NotificationPort {
  send(
    message: NotificationMessage,
    context: NotificationDeliveryContext,
  ): Promise<void>;
}
