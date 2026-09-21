import type { MessagingChannel } from './messaging-message.js';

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

export function defaultMessagingScenario(
  channel: MessagingChannel,
): MessagingScenarioState {
  return {
    channel,
    scenario: 'SUCCESS',
    remainingFailures: 0,
    delayMs: 0,
    updatedAt: new Date().toISOString(),
  };
}
