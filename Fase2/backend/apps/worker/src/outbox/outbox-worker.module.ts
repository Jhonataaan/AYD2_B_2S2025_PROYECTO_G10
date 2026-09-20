import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OutboxHandlerRegistry, OutboxModule } from '@sgo/outbox';
import { OutboxJobDispatcher } from './outbox-job-dispatcher.service.js';
import { OUTBOX_WORKER_OPTIONS } from './outbox-worker.options.js';
import { OutboxWorkerService } from './outbox-worker.service.js';

@Module({
  imports: [OutboxModule],
  providers: [
    OutboxHandlerRegistry,
    {
      provide: OUTBOX_WORKER_OPTIONS,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        pollIntervalMs: config.get<number>(
          'OUTBOX_WORKER_POLL_INTERVAL_MS',
          1_000,
        ),
        shutdownTimeoutMs: config.get<number>(
          'OUTBOX_WORKER_SHUTDOWN_TIMEOUT_MS',
          30_000,
        ),
        batchSize: config.get<number>('OUTBOX_WORKER_BATCH_SIZE', 10),
        leaseDurationMs: config.get<number>(
          'OUTBOX_WORKER_LEASE_DURATION_MS',
          60_000,
        ),
        maxAttempts: config.get<number>('OUTBOX_WORKER_MAX_ATTEMPTS', 5),
        retryBaseDelayMs: config.get<number>(
          'OUTBOX_WORKER_RETRY_BASE_DELAY_MS',
          1_000,
        ),
        retryMaxDelayMs: config.get<number>(
          'OUTBOX_WORKER_RETRY_MAX_DELAY_MS',
          60_000,
        ),
      }),
    },
    OutboxJobDispatcher,
    OutboxWorkerService,
  ],
  exports: [OutboxHandlerRegistry],
})
export class OutboxWorkerModule {}
