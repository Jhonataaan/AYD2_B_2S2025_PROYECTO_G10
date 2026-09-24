import { describe, expect, it, vi } from 'vitest';
import { OutboxWorkerService } from './outbox-worker.service.js';
import type { OutboxWorkerOptions } from './outbox-worker.options.js';

describe('OutboxWorkerService', () => {
  it('stops polling promptly during application shutdown', async () => {
    const dispatcher = { processBatch: vi.fn().mockResolvedValue(0) };
    const options: OutboxWorkerOptions = {
      pollIntervalMs: 60_000,
      shutdownTimeoutMs: 1_000,
      batchSize: 1,
      leaseDurationMs: 60_000,
      maxAttempts: 3,
      retryBaseDelayMs: 1_000,
      retryMaxDelayMs: 30_000,
    };
    const service = new OutboxWorkerService(dispatcher as never, options);

    service.onApplicationBootstrap();
    await service.onModuleDestroy();

    expect(dispatcher.processBatch).toHaveBeenCalledTimes(1);
  });

  it('cancels active handlers after the bounded graceful shutdown period', async () => {
    let handlerCancellationSignal: AbortSignal | undefined;
    const dispatcher = {
      processBatch: vi.fn(
        (signal: AbortSignal) =>
          new Promise<number>((resolve) => {
            handlerCancellationSignal = signal;
            signal.addEventListener('abort', () => resolve(1), { once: true });
          }),
      ),
    };
    const options: OutboxWorkerOptions = {
      pollIntervalMs: 60_000,
      shutdownTimeoutMs: 10,
      batchSize: 1,
      leaseDurationMs: 60_000,
      maxAttempts: 3,
      retryBaseDelayMs: 1_000,
      retryMaxDelayMs: 30_000,
    };
    const service = new OutboxWorkerService(dispatcher as never, options);

    service.onApplicationBootstrap();
    await service.onModuleDestroy();

    expect(handlerCancellationSignal?.aborted).toBe(true);
  });
});
