import type { OperationContext } from '../common/operation-context.js';

export const NOTIFICATION_PORT = Symbol('NOTIFICATION_PORT');

export interface NotificationMessage {
  recipient: string;
  channel: 'EMAIL' | 'SMS';
  template: string;
  variables: Record<string, string>;
}

export interface NotificationPort {
  send(message: NotificationMessage, context: OperationContext): Promise<void>;
}
