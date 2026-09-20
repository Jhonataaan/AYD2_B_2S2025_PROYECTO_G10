import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type {
  MessagingChannel,
  MessagingMessageRecord,
  MessagingStatus,
} from '../domain/messaging-message.js';
import type { MessagingScenarioState } from '../domain/messaging-scenario.js';
import { defaultMessagingScenario } from '../domain/messaging-scenario.js';

export interface StoredMessagingMessage {
  record: MessagingMessageRecord;
  fingerprint: string;
}

const MAX_RETAINED_SANITIZED_ERRORS = 20;

/** El estado simulado vive en memoria y se limpia al reiniciar o ejecutar reset. */
@Injectable()
export class MessagingStoreRepository {
  private readonly scenarios = new Map<
    MessagingChannel,
    MessagingScenarioState
  >();
  private readonly messages = new Map<string, StoredMessagingMessage>();

  getScenario(channel: MessagingChannel): MessagingScenarioState {
    return {
      ...(this.scenarios.get(channel) ?? defaultMessagingScenario(channel)),
    };
  }

  setScenario(state: MessagingScenarioState): void {
    this.scenarios.set(state.channel, { ...state });
  }

  consumePlannedFailure(channel: MessagingChannel): boolean {
    const scenario = this.getScenario(channel);
    if (
      scenario.scenario !== 'FAIL_FIRST_N' ||
      scenario.remainingFailures === 0
    ) {
      return false;
    }

    this.setScenario({
      ...scenario,
      remainingFailures: scenario.remainingFailures - 1,
      updatedAt: new Date().toISOString(),
    });
    return true;
  }

  findMessage(idempotencyKey: string): StoredMessagingMessage | undefined {
    const message = this.messages.get(idempotencyKey);
    return message ? this.copyStoredMessage(message) : undefined;
  }

  recordAttempt(input: {
    channel: MessagingChannel;
    template: string;
    idempotencyKey: string;
    fingerprint: string;
    errorCode: string | null;
  }): MessagingMessageRecord {
    const key = input.idempotencyKey;
    const now = new Date().toISOString();
    const existing = this.messages.get(key);
    const status: MessagingStatus = input.errorCode ? 'FAILED' : 'SENT';
    const sanitizedErrors = input.errorCode
      ? [...(existing?.record.sanitizedErrors ?? []), input.errorCode].slice(
          -MAX_RETAINED_SANITIZED_ERRORS,
        )
      : (existing?.record.sanitizedErrors ?? []);
    const record: MessagingMessageRecord = existing
      ? {
          ...existing.record,
          status,
          attempts: existing.record.attempts + 1,
          sanitizedErrors,
          updatedAt: now,
        }
      : {
          messageId: randomUUID(),
          channel: input.channel,
          template: input.template,
          idempotencyKey: input.idempotencyKey,
          status,
          attempts: 1,
          sanitizedErrors,
          createdAt: now,
          updatedAt: now,
        };

    this.messages.set(key, { record, fingerprint: input.fingerprint });
    return { ...record, sanitizedErrors: [...record.sanitizedErrors] };
  }

  listMessages(input: {
    channel?: MessagingChannel;
    page: number;
    limit: number;
  }): { data: MessagingMessageRecord[]; total: number } {
    const allMessages = [...this.messages.values()]
      .map(({ record }) => record)
      .filter((record) => !input.channel || record.channel === input.channel)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    const start = (input.page - 1) * input.limit;

    return {
      data: allMessages.slice(start, start + input.limit).map((record) => ({
        ...record,
        sanitizedErrors: [...record.sanitizedErrors],
      })),
      total: allMessages.length,
    };
  }

  reset(channel?: MessagingChannel): void {
    if (channel) {
      this.scenarios.delete(channel);
      for (const [key, message] of this.messages) {
        if (message.record.channel === channel) this.messages.delete(key);
      }
      return;
    }

    this.scenarios.clear();
    this.messages.clear();
  }

  private copyStoredMessage(
    message: StoredMessagingMessage,
  ): StoredMessagingMessage {
    return {
      record: {
        ...message.record,
        sanitizedErrors: [...message.record.sanitizedErrors],
      },
      fingerprint: message.fingerprint,
    };
  }
}
