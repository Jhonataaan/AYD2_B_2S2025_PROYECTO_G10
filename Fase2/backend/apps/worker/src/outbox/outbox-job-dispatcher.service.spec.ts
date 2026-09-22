import { describe, expect, it, vi } from 'vitest';
import {
  OutboxHandlerRegistry,
  OutboxJobError,
  type ClaimedOutboxJob,
  type OutboxJobHandler,
  type OutboxJobMessage,
  type OutboxWorkerStore,
} from '@sgo/outbox';
import { OutboxJobDispatcher } from './outbox-job-dispatcher.service.js';
import type { OutboxWorkerOptions } from './outbox-worker.options.js';

const options: OutboxWorkerOptions = {
  pollIntervalMs: 1_000,
  shutdownTimeoutMs: 30_000,
  batchSize: 5,
  leaseDurationMs: 60_000,
  maxAttempts: 3,
  retryBaseDelayMs: 1_000,
  retryMaxDelayMs: 30_000,
};

const job: ClaimedOutboxJob = {
  id: 'job-123',
  jobType: 'test.job',
  aggregateType: 'TEST',
  aggregateId: 'aggregate-123',
  payloadVersion: 1,
  payload: { value: 'sample' },
  deduplicationKey: 'test-job-aggregate-123',
  correlationId: null,
  attemptCount: 1,
  attemptsInCycle: 1,
  leaseToken: 'lease-456',
  leaseExpiresAt: new Date('2026-09-20T12:00:00Z'),
};

function makeDispatcher(
  handler: OutboxJobHandler | undefined,
  workerOptions: OutboxWorkerOptions = options,
) {
  const store = {
    claimBatch: vi.fn().mockResolvedValue([job]),
    renewLease: vi.fn().mockResolvedValue(true),
    markSucceeded: vi.fn().mockResolvedValue(true),
    markFailed: vi
      .fn()
      .mockResolvedValue({ status: 'RETRY_SCHEDULED', attemptCount: 1 }),
  };
  const registry = new OutboxHandlerRegistry();
  if (handler) registry.register(handler);
  return {
    dispatcher: new OutboxJobDispatcher(
      store as unknown as OutboxWorkerStore,
      registry,
      workerOptions,
    ),
    store,
  };
}

describe('OutboxJobDispatcher', () => {
  it('does not claim any work when there are no registered handlers', async () => {
    const { dispatcher, store } = makeDispatcher(undefined);

    await expect(dispatcher.processBatch()).resolves.toBe(0);
    expect(store.claimBatch).not.toHaveBeenCalled();
  });

  it('runs the handler outside the store claim and completes using the lease token', async () => {
    const handle = vi
      .fn(async (_message: OutboxJobMessage) => undefined)
      .mockResolvedValue(undefined);
    const { dispatcher, store } = makeDispatcher({
      jobType: 'test.job',
      handle,
    });

    await expect(dispatcher.processBatch()).resolves.toBe(1);

    expect(store.claimBatch).toHaveBeenCalledWith({
      batchSize: options.batchSize,
      leaseDurationMs: options.leaseDurationMs,
      maxAttempts: options.maxAttempts,
      jobTypes: ['test.job'],
    });
    expect(handle).toHaveBeenCalledWith(
      {
        id: job.id,
        jobType: job.jobType,
        aggregateType: job.aggregateType,
        aggregateId: job.aggregateId,
        payloadVersion: job.payloadVersion,
        payload: job.payload,
        deduplicationKey: job.deduplicationKey,
        correlationId: job.correlationId,
        attemptCount: job.attemptCount,
        attemptsInCycle: job.attemptsInCycle,
      },
      { signal: expect.any(AbortSignal) },
    );
    expect(store.markSucceeded).toHaveBeenCalledWith(job.id, job.leaseToken);
    expect(store.markFailed).not.toHaveBeenCalled();
  });

  it('records handler failures through the retry policy without leaking raw errors', async () => {
    const handle = vi
      .fn(async (_message: OutboxJobMessage) => undefined)
      .mockRejectedValue(new OutboxJobError('PROVIDER_TIMEOUT'));
    const { dispatcher, store } = makeDispatcher({
      jobType: 'test.job',
      handle,
    });

    await dispatcher.processBatch();

    expect(store.markFailed).toHaveBeenCalledWith(
      job.id,
      job.leaseToken,
      expect.any(OutboxJobError),
      {
        maxAttempts: options.maxAttempts,
        baseDelayMs: options.retryBaseDelayMs,
        maxDelayMs: options.retryMaxDelayMs,
      },
    );
    expect(store.markSucceeded).not.toHaveBeenCalled();
  });

  it('renews a long-running lease and avoids finalizing after ownership is lost', async () => {
    vi.useFakeTimers();
    try {
      let finishHandler!: () => void;
      let signalHandlerStarted!: () => void;
      const started = new Promise<void>((resolve) => {
        signalHandlerStarted = resolve;
      });
      const handle = vi.fn(
        async (_message: OutboxJobMessage) =>
          new Promise<void>((resolve) => {
            finishHandler = resolve;
            signalHandlerStarted();
          }),
      );
      const workerOptions = { ...options, leaseDurationMs: 30 };
      const { dispatcher, store } = makeDispatcher(
        { jobType: 'test.job', handle },
        workerOptions,
      );
      store.renewLease.mockResolvedValue(false);
      const processing = dispatcher.processBatch();

      await started;
      await vi.advanceTimersByTimeAsync(10);
      finishHandler();
      await expect(processing).resolves.toBe(1);

      expect(store.renewLease).toHaveBeenCalledWith(
        job.id,
        job.leaseToken,
        workerOptions.leaseDurationMs,
      );
      expect(store.markSucceeded).not.toHaveBeenCalled();
      expect(store.markFailed).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('stops waiting for a handler after cancellation and leaves its lease to expire', async () => {
    let handlerStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      handlerStarted = resolve;
    });
    const handle = vi.fn(
      async (_message: OutboxJobMessage) =>
        new Promise<void>(() => handlerStarted()),
    );
    const { dispatcher, store } = makeDispatcher({
      jobType: 'test.job',
      handle,
    });
    const cancellation = new AbortController();
    const processing = dispatcher.processBatch(cancellation.signal);

    await started;
    cancellation.abort();
    await expect(processing).resolves.toBe(1);

    expect(store.markSucceeded).not.toHaveBeenCalled();
    expect(store.markFailed).not.toHaveBeenCalled();
  });
});
