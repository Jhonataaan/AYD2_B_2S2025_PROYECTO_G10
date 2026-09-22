import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import type {
  NotificationDeliveryContext,
  NotificationMessage,
} from '@sgo/contracts';
import { OutboxJobError } from '@sgo/outbox';
import { MessagingHttpAdapter } from './messaging-http.adapter.js';

const message: NotificationMessage = {
  channel: 'EMAIL',
  recipient: 'client@example.com',
  template: 'order-status-updated-v1',
  variables: { newStatus: 'CONFIRMED' },
};

const context: NotificationDeliveryContext = {
  correlationId: 'correlation-1',
  idempotencyKey: 'notification:job-1:EMAIL',
};

function makeAdapter(timeoutMs = 100) {
  const config = {
    get: vi.fn((key: string, fallback: unknown) => {
      if (key === 'MESSAGING_BASE_URL') return 'http://messaging:3000/';
      if (key === 'MESSAGING_REQUEST_TIMEOUT_MS') return timeoutMs;
      return fallback;
    }),
  };
  return new MessagingHttpAdapter(config as unknown as ConfigService);
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('MessagingHttpAdapter', () => {
  it('sends the channel message with stable idempotency and correlation headers', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          messageId: 'message-1',
          channel: 'EMAIL',
          idempotencyKey: context.idempotencyKey,
          status: 'SENT',
        }),
        { status: 201 },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    await makeAdapter().send(message, context);

    expect(fetchMock).toHaveBeenCalledWith(
      'http://messaging:3000/messages',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'idempotency-key': context.idempotencyKey,
          'x-correlation-id': context.correlationId,
        }),
        body: JSON.stringify(message),
      }),
    );
  });

  it('maps an HTTP timeout response to a sanitized Outbox error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(null, { status: 408 })),
    );

    await expect(makeAdapter().send(message, context)).rejects.toMatchObject({
      code: 'PROVIDER_TIMEOUT',
    });
  });

  it('aborts a stalled request at the configured timeout', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () =>
            reject(new Error('aborted')),
          );
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const sending = makeAdapter(250).send(message, context);
    const rejection = expect(sending).rejects.toMatchObject({
      code: 'PROVIDER_TIMEOUT',
    } satisfies Partial<OutboxJobError>);

    await vi.advanceTimersByTimeAsync(250);
    await rejection;
  });

  it('validates provider success responses before acknowledging delivery', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ status: 'FAILED' }), { status: 200 }),
        ),
    );

    await expect(makeAdapter().send(message, context)).rejects.toMatchObject({
      code: 'PROVIDER_INVALID_RESPONSE',
    });
  });
});
