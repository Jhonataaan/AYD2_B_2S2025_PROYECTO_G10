import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { fetchSimulator } from '@sgo/platform';
import { OutboxJobError } from '@sgo/outbox';
import type {
  NotificationDeliveryContext,
  NotificationMessage,
  NotificationPort,
} from '@sgo/contracts';

interface MessagingResponse {
  messageId: string;
  channel: string;
  idempotencyKey: string;
  status: string;
}

@Injectable()
export class MessagingHttpAdapter implements NotificationPort {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(config: ConfigService) {
    this.baseUrl = config
      .get<string>('MESSAGING_BASE_URL', 'http://messaging:3000')
      .replace(/\/$/, '');
    this.timeoutMs = config.get<number>('MESSAGING_REQUEST_TIMEOUT_MS', 10_000);
  }

  async send(
    message: NotificationMessage,
    context: NotificationDeliveryContext,
  ): Promise<void> {
    if (context.signal?.aborted) {
      throw new OutboxJobError('PROVIDER_UNAVAILABLE');
    }

    const controller = new AbortController();
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.timeoutMs);
    const forwardCancellation = () => controller.abort();
    context.signal?.addEventListener('abort', forwardCancellation, {
      once: true,
    });

    try {
      const response = await fetchSimulator(`${this.baseUrl}/messages`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'idempotency-key': context.idempotencyKey,
          'x-correlation-id': context.correlationId,
        },
        body: JSON.stringify(message),
        signal: controller.signal,
      });

      if (!response.ok) {
        if (response.status === 408) {
          throw new OutboxJobError('PROVIDER_TIMEOUT');
        }
        if (response.status === 429 || response.status >= 500) {
          throw new OutboxJobError('PROVIDER_UNAVAILABLE');
        }
        throw new OutboxJobError('PROVIDER_REJECTED');
      }

      let body: unknown;
      try {
        body = await response.json();
      } catch {
        throw new OutboxJobError('PROVIDER_INVALID_RESPONSE');
      }

      if (!isMessagingResponse(body)) {
        throw new OutboxJobError('PROVIDER_INVALID_RESPONSE');
      }
      if (
        body.status !== 'SENT' ||
        body.channel !== message.channel ||
        body.idempotencyKey !== context.idempotencyKey
      ) {
        throw new OutboxJobError('PROVIDER_INVALID_RESPONSE');
      }
    } catch (error) {
      if (error instanceof OutboxJobError) throw error;
      if (context.signal?.aborted) {
        throw new OutboxJobError('PROVIDER_UNAVAILABLE');
      }
      if (timedOut) {
        throw new OutboxJobError('PROVIDER_TIMEOUT');
      }
      throw new OutboxJobError('PROVIDER_UNAVAILABLE');
    } finally {
      clearTimeout(timeout);
      context.signal?.removeEventListener('abort', forwardCancellation);
    }
  }
}

function isMessagingResponse(value: unknown): value is MessagingResponse {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }

  const response = value as Record<string, unknown>;
  return (
    typeof response.messageId === 'string' &&
    response.messageId.length > 0 &&
    typeof response.channel === 'string' &&
    typeof response.idempotencyKey === 'string' &&
    typeof response.status === 'string'
  );
}
