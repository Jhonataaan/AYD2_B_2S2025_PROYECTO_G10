import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  OutboxHandlerRegistry,
  OutboxJobError,
  OutboxWorkerStore,
  type ClaimedOutboxJob,
} from '@sgo/outbox';
import {
  OUTBOX_WORKER_OPTIONS,
  type OutboxWorkerOptions,
} from './outbox-worker.options.js';

@Injectable()
export class OutboxJobDispatcher {
  private readonly logger = new Logger(OutboxJobDispatcher.name);

  constructor(
    private readonly store: OutboxWorkerStore,
    private readonly handlers: OutboxHandlerRegistry,
    @Inject(OUTBOX_WORKER_OPTIONS)
    private readonly options: OutboxWorkerOptions,
  ) {}

  get hasRegisteredHandlers(): boolean {
    return this.handlers.registeredJobTypes.length > 0;
  }

  async processBatch(
    handlerCancellationSignal: AbortSignal = new AbortController().signal,
  ): Promise<number> {
    const jobTypes = this.handlers.registeredJobTypes;
    if (jobTypes.length === 0) return 0;

    const jobs = await raceWithCancellation(
      this.store.claimBatch({
        batchSize: this.options.batchSize,
        leaseDurationMs: this.options.leaseDurationMs,
        maxAttempts: this.options.maxAttempts,
        jobTypes,
      }),
      handlerCancellationSignal,
    );
    if (!jobs) return 0;
    await Promise.all(
      jobs.map((job) => this.processJob(job, handlerCancellationSignal)),
    );
    return jobs.length;
  }

  private async processJob(
    job: ClaimedOutboxJob,
    handlerCancellationSignal: AbortSignal,
  ): Promise<void> {
    const handler = this.handlers.get(job.jobType);
    if (!handler) {
      this.logger.error(
        `Claimed Outbox job ${job.id} has no registered handler; recording a retry.`,
      );
      await this.recordFailure(
        job,
        new OutboxJobError('HANDLER_ERROR'),
        handlerCancellationSignal,
      );
      return;
    }

    if (handlerCancellationSignal.aborted) return;

    const lease = this.startLeaseHeartbeat(job);
    const handlerOutcome = handler
      .handle(toJobMessage(job), { signal: handlerCancellationSignal })
      .then(
        () => ({ kind: 'succeeded' as const }),
        (error: unknown) => ({ kind: 'failed' as const, error }),
      );
    const outcome = await raceWithCancellation(
      handlerOutcome,
      handlerCancellationSignal,
    );
    if (!outcome) {
      lease.stop();
      this.logger.warn(
        `Outbox job ${job.id} was interrupted during shutdown and will be reclaimed after lease expiry.`,
      );
      return;
    }
    lease.stop();

    if (!lease.isOwned) {
      this.logger.warn(
        `Outbox job ${job.id} lost its lease before the handler finished; its outcome was not finalized.`,
      );
      return;
    }

    if (outcome.kind === 'failed') {
      await this.recordFailure(job, outcome.error, handlerCancellationSignal);
      return;
    }

    try {
      const completed = await raceWithCancellation(
        this.store.markSucceeded(job.id, job.leaseToken),
        handlerCancellationSignal,
      );
      if (completed === undefined) return;
      if (!completed) {
        this.logger.warn(
          `Outbox job ${job.id} completion was rejected because its lease is no longer current.`,
        );
      }
    } catch {
      this.logger.error(
        `Could not persist successful completion for Outbox job ${job.id}; it will be reclaimed after lease expiry.`,
      );
    }
  }

  private async recordFailure(
    job: ClaimedOutboxJob,
    error: unknown,
    handlerCancellationSignal: AbortSignal,
  ): Promise<void> {
    try {
      const result = await raceWithCancellation(
        this.store.markFailed(job.id, job.leaseToken, error, {
          maxAttempts: this.options.maxAttempts,
          baseDelayMs: this.options.retryBaseDelayMs,
          maxDelayMs: this.options.retryMaxDelayMs,
        }),
        handlerCancellationSignal,
      );
      if (result === undefined) return;
      if (!result) {
        this.logger.warn(
          `Outbox job ${job.id} failure was not recorded because its lease is no longer current.`,
        );
        return;
      }

      const errorCode =
        error instanceof OutboxJobError
          ? error.code
          : 'UNEXPECTED_HANDLER_ERROR';
      this.logger.warn(
        `Outbox job ${job.id} failed with ${errorCode}; status is ${result.status}.`,
      );
    } catch {
      this.logger.error(
        `Could not persist failure for Outbox job ${job.id}; it will be reclaimed after lease expiry.`,
      );
    }
  }

  private startLeaseHeartbeat(job: ClaimedOutboxJob): {
    isOwned: boolean;
    stop: () => void;
  } {
    const intervalMs = Math.max(
      1,
      Math.floor(this.options.leaseDurationMs / 3),
    );
    let stopped = false;
    let isOwned = true;
    let renewalWarningLogged = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let wakeSleep: (() => void) | undefined;

    const renewalLoop = async (): Promise<void> => {
      while (!stopped && isOwned) {
        await new Promise<void>((resolve) => {
          wakeSleep = resolve;
          timer = setTimeout(resolve, intervalMs);
        });
        wakeSleep = undefined;
        timer = undefined;
        if (stopped) break;

        try {
          const renewed = await this.store.renewLease(
            job.id,
            job.leaseToken,
            this.options.leaseDurationMs,
          );
          if (stopped) break;
          isOwned = renewed;
          renewalWarningLogged = false;
        } catch {
          if (stopped) break;
          if (!renewalWarningLogged) {
            this.logger.warn(
              `Temporary error renewing Outbox job ${job.id}; the worker will retry while ownership is uncertain.`,
            );
            renewalWarningLogged = true;
          }
          continue;
        }
        if (!isOwned) {
          this.logger.warn(
            `Outbox job ${job.id} lease renewal was rejected; another worker may reclaim it.`,
          );
        }
      }
    };

    void renewalLoop();
    return {
      get isOwned() {
        return isOwned;
      },
      stop: () => {
        stopped = true;
        if (timer) clearTimeout(timer);
        wakeSleep?.();
      },
    };
  }
}

function toJobMessage(job: ClaimedOutboxJob) {
  return {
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
  };
}

function raceWithCancellation<T>(
  operation: Promise<T>,
  signal: AbortSignal,
): Promise<T | undefined> {
  if (signal.aborted) return Promise.resolve(undefined);

  return new Promise((resolve, reject) => {
    const cleanup = () => signal.removeEventListener('abort', onAbort);
    const onAbort = () => {
      cleanup();
      resolve(undefined);
    };

    signal.addEventListener('abort', onAbort, { once: true });
    operation.then(
      (value) => {
        cleanup();
        resolve(value);
      },
      (error: unknown) => {
        cleanup();
        reject(error);
      },
    );
    if (signal.aborted) onAbort();
  });
}
