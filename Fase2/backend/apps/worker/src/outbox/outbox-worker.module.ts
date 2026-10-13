import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IdentityModule } from '@sgo/identity';
import { OutboxHandlerRegistry, OutboxModule } from '@sgo/outbox';
import { NotificationsPersistenceModule } from '@sgo/notifications';
import { NOTIFICATION_PORT } from '@sgo/contracts';
import { MessagingHttpAdapter } from '../notifications/messaging-http.adapter.js';
import {
  NotificationOutboxHandlerRegistrar,
  OrderStatusNotificationHandler,
} from '../notifications/order-status-notification.handler.js';
import { IncidentStatusNotificationHandler } from '../notifications/incident-status-notification.handler.js';
import { ShipmentIncidentNotificationHandler } from '../notifications/shipment-incident-notification.handler.js';
import { PaymentStatusNotificationHandler } from '../notifications/payment-status-notification.handler.js';
import { NotificationDeliveryService } from '../notifications/notification-delivery.service.js';
import { OutboxJobDispatcher } from './outbox-job-dispatcher.service.js';
import { OUTBOX_WORKER_OPTIONS } from './outbox-worker.options.js';
import { OutboxWorkerService } from './outbox-worker.service.js';

@Module({
  imports: [OutboxModule, IdentityModule, NotificationsPersistenceModule],
  providers: [
    OutboxHandlerRegistry,
    MessagingHttpAdapter,
    NotificationDeliveryService,
    OrderStatusNotificationHandler,
    IncidentStatusNotificationHandler,
    ShipmentIncidentNotificationHandler,
    PaymentStatusNotificationHandler,
    NotificationOutboxHandlerRegistrar,
    { provide: NOTIFICATION_PORT, useExisting: MessagingHttpAdapter },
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
          30_000,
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
  exports: [
    OutboxHandlerRegistry,
    OUTBOX_WORKER_OPTIONS,
    NotificationDeliveryService,
  ],
})
export class OutboxWorkerModule {}
