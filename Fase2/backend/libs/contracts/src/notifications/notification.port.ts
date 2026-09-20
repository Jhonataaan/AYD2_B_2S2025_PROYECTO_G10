import type { OperationContext } from '../common/operation-context.js';
import type { NotificationChannelName } from './notification.contracts.js';

export const NOTIFICATION_PORT = Symbol('NOTIFICATION_PORT');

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
}

export interface NotificationPort {
  send(
    message: NotificationMessage,
    context: NotificationDeliveryContext,
  ): Promise<void>;
}
