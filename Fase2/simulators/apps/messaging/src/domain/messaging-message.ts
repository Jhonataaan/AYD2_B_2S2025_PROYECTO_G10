import { createHash } from 'node:crypto';

export const MESSAGING_CHANNELS = ['EMAIL', 'SMS', 'PUSH'] as const;
export type MessagingChannel = (typeof MESSAGING_CHANNELS)[number];

export const MESSAGING_STATUSES = ['SENT', 'FAILED'] as const;
export type MessagingStatus = (typeof MESSAGING_STATUSES)[number];

export interface SendMessageInput {
  channel: MessagingChannel;
  recipient: string;
  template: string;
  variables?: Record<string, string>;
}

/** Historial seguro: omite el destinatario y las variables dinámicas. */
export interface MessagingMessageRecord {
  messageId: string;
  channel: MessagingChannel;
  template: string;
  idempotencyKey: string;
  status: MessagingStatus;
  attempts: number;
  sanitizedErrors: string[];
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedMessages {
  data: MessagingMessageRecord[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export function fingerprintMessage(input: SendMessageInput): string {
  const variables = Object.fromEntries(
    Object.entries(input.variables ?? {}).sort(([left], [right]) =>
      left.localeCompare(right),
    ),
  );
  const canonicalInput = JSON.stringify({
    channel: input.channel,
    recipient: input.recipient,
    template: input.template,
    variables,
  });

  return createHash('sha256').update(canonicalInput).digest('hex');
}
