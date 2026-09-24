export const MESSAGING_CHANNELS = ['EMAIL', 'SMS', 'PUSH'] as const;

export type MessagingChannel = (typeof MESSAGING_CHANNELS)[number];

export const MESSAGING_SCENARIOS = [
  'SUCCESS',
  'HTTP_500',
  'TIMEOUT',
  'CHANNEL_DOWN',
  'FAIL_FIRST_N',
] as const;

export type MessagingScenarioType = (typeof MESSAGING_SCENARIOS)[number];

export interface MessagingScenarioState {
  channel: MessagingChannel;
  scenario: MessagingScenarioType;
  remainingFailures: number;
  delayMs: number;
  updatedAt: string;
}

export interface SetMessagingScenarioRequest {
  channel: MessagingChannel;
  scenario: MessagingScenarioType;
  failFirstN?: number;
  delayMs?: number;
}

export interface MessagingMessageRecord {
  messageId: string;
  channel: MessagingChannel;
  template: string;
  idempotencyKey: string;
  status: 'SENT' | 'FAILED';
  attempts: number;
  sanitizedErrors: string[];
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedMessagingMessages {
  data: MessagingMessageRecord[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface MessagingSimulatorHealth {
  status: 'ok' | 'ready' | 'down';
  service: string;
  timestamp: string;
}
