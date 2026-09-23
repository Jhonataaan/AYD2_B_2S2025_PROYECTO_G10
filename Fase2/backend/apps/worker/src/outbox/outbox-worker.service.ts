import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
  Inject,
} from '@nestjs/common';
import {
  OUTBOX_WORKER_OPTIONS,
  type OutboxWorkerOptions,
} from './outbox-worker.options.js';
import { OutboxJobDispatcher } from './outbox-job-dispatcher.service.js';

@Injectable()
export class OutboxWorkerService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(OutboxWorkerService.name);
  private readonly pollingController = new AbortController();
  private readonly handlerAbortController = new AbortController();
  private loop?: Promise<void>;

  constructor(
    private readonly dispatcher: OutboxJobDispatcher,
    @Inject(OUTBOX_WORKER_OPTIONS)
    private readonly options: OutboxWorkerOptions,
  ) {}

  onApplicationBootstrap(): void {
    this.logger.log('PostgreSQL Outbox worker polling has started.');
    if (!this.dispatcher.hasRegisteredHandlers) {
      this.logger.warn(
        'No Outbox job handlers are registered; persisted jobs will remain untouched.',
      );
    }
    this.loop = this.pollUntilShutdown();
  }

  async onModuleDestroy(): Promise<void> {
    this.pollingController.abort();
    if (!this.loop) return;

    const drained = await waitForPromiseOrTimeout(
      this.loop,
      this.options.shutdownTimeoutMs,
    );
    if (!drained) {
      this.logger.warn(
        'Outbox worker exceeded its graceful shutdown timeout; cancelling handlers and leaving unfinished jobs for lease recovery.',
      );
      this.handlerAbortController.abort();
      await waitForPromiseOrTimeout(this.loop, 1_000);
    }
    this.logger.log('PostgreSQL Outbox worker polling has stopped.');
  }

  private async pollUntilShutdown(): Promise<void> {
    while (!this.pollingController.signal.aborted) {
      let processed = 0;
      try {
        processed = await this.dispatcher.processBatch(
          this.handlerAbortController.signal,
        );
      } catch (err: unknown) {
        this.logger.error(
          `Outbox polling failed; the worker will retry after the configured delay: ${
            err instanceof Error ? err.message : String(err)
          }`,
          err instanceof Error ? err.stack : undefined,
        );
      }

      if (processed === 0) {
        await waitForNextPoll(
          this.options.pollIntervalMs,
          this.pollingController.signal,
        );
      }
    }
  }
}

function waitForPromiseOrTimeout(
  promise: Promise<void>,
  durationMs: number,
): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), durationMs);
    promise.then(
      () => {
        clearTimeout(timer);
        resolve(true);
      },
      () => {
        clearTimeout(timer);
        resolve(true);
      },
    );
  });
}

function waitForNextPoll(
  durationMs: number,
  signal: AbortSignal,
): Promise<void> {
  if (signal.aborted) return Promise.resolve();

  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', stopWaiting);
      resolve();
    }, durationMs);
    const stopWaiting = () => {
      clearTimeout(timer);
      resolve();
    };
    signal.addEventListener('abort', stopWaiting, { once: true });
  });
}
