import { Injectable, type OnModuleInit } from '@nestjs/common';
import { Inject } from '@nestjs/common';
import {
  IdentityContactReader,
  type IdentityNotificationContact,
} from '@sgo/identity';
import {
  NotificationDeliveryStore,
  type NotificationHistoryAttempt,
} from '@sgo/notifications';
import type {
  NotificationChannel,
  NotificationPort,
  OrderStatusNotificationPayload,
} from '@sgo/contracts';
import {
  NOTIFICATION_CHANNELS,
  NOTIFICATION_PORT,
  ORDER_STATUS_NOTIFICATION_JOB_TYPE,
} from '@sgo/contracts';
import {
  OutboxHandlerRegistry,
  OutboxJobError,
  type OutboxJobHandler,
  type OutboxJobMessage,
} from '@sgo/outbox';
import type { OutboxWorkerOptions } from '../outbox/outbox-worker.options.js';
import { OUTBOX_WORKER_OPTIONS } from '../outbox/outbox-worker.options.js';

const ORDER_STATUSES = new Set([
  'PENDING_PAYMENT',
  'PAYMENT_UNKNOWN',
  'PAID',
  'PENDING_FISCAL',
  'CONFIRMED',
  'PREPARING',
  'IN_TRANSIT',
  'DELIVERED',
  'CANCELED',
  'REFUNDED',
]);

@Injectable()
export class OrderStatusNotificationHandler implements OutboxJobHandler {
  // TODO: Agregar el contrato/handler de incidencia cuando el módulo
  // propietario exponga su evento de negocio; este handler solo procesa cambios
  // de estado de orden.
  readonly jobType = ORDER_STATUS_NOTIFICATION_JOB_TYPE;

  constructor(
    private readonly deliveryStore: NotificationDeliveryStore,
    private readonly identityContactReader: IdentityContactReader,
    @Inject(NOTIFICATION_PORT)
    private readonly notificationPort: NotificationPort,
    @Inject(OUTBOX_WORKER_OPTIONS)
    private readonly workerOptions: OutboxWorkerOptions,
  ) {}

  async handle(
    job: OutboxJobMessage,
    context: { signal: AbortSignal },
  ): Promise<void> {
    const payload = this.parsePayload(job);
    const [contact, preferences] = await Promise.all([
      this.identityContactReader.findNotificationContact(payload.userId),
      this.deliveryStore.findPreferences(payload.userId),
    ]);
    if (!contact) {
      throw new OutboxJobError('INVALID_JOB_PAYLOAD');
    }

    const enabledByChannel: Record<NotificationChannel, boolean> = {
      EMAIL: preferences.emailEnabled,
      SMS: preferences.smsEnabled,
      PUSH: preferences.pushEnabled,
    };
    const failedChannels: OutboxJobError[] = [];

    for (const channel of NOTIFICATION_CHANNELS) {
      if (context.signal.aborted) {
        throw new OutboxJobError('PROVIDER_UNAVAILABLE');
      }
      if (!enabledByChannel[channel]) continue;

      const idempotencyKey = `notification:${job.id}:${channel}`;
      const attempt: NotificationHistoryAttempt = {
        userId: payload.userId,
        orderId: payload.orderId,
        outboxJobId: job.id,
        deduplicationKey: idempotencyKey,
        eventType: 'ORDER_STATUS_CHANGED',
        channel,
        payloadVersion: job.payloadVersion,
        correlationId: job.correlationId,
      };

      const destination = this.resolveDestination(channel, contact);
      if (!destination) {
        await this.deliveryStore.markRecipientUnavailable(attempt);
        continue;
      }

      const alreadySent = await this.deliveryStore.beginAttempt(attempt);
      if (alreadySent) continue;

      try {
        await this.notificationPort.send(
          {
            channel,
            recipient: destination,
            template: 'order-status-updated-v1',
            variables: {
              orderNumber: payload.orderNumber,
              previousStatus: payload.previousStatus,
              newStatus: payload.newStatus,
            },
          },
          {
            correlationId: job.correlationId ?? job.id,
            idempotencyKey,
            signal: context.signal,
          },
        );
      } catch (error) {
        if (context.signal.aborted) {
          throw error instanceof OutboxJobError
            ? error
            : new OutboxJobError('PROVIDER_UNAVAILABLE');
        }

        const safeError =
          error instanceof OutboxJobError
            ? error
            : new OutboxJobError('PROVIDER_UNAVAILABLE');
        const finalFailure =
          job.attemptsInCycle >= this.workerOptions.maxAttempts;
        await this.deliveryStore.markFailed(
          idempotencyKey,
          finalFailure ? 'FAILED' : 'PENDING',
          safeError.code,
        );
        failedChannels.push(safeError);
        continue;
      }

      await this.deliveryStore.markSent(idempotencyKey);
    }

    if (failedChannels.length > 0) {
      throw failedChannels[0];
    }
  }

  private resolveDestination(
    channel: NotificationChannel,
    recipient: IdentityNotificationContact,
  ): string | null {
    switch (channel) {
      case 'EMAIL':
        return recipient.email.trim() || null;
      case 'SMS':
        return recipient.phone?.trim() || null;
      case 'PUSH':
        // El simulador usa el ID de usuario como destino lógico; no existe aún registro de dispositivos.
        return recipient.userId;
    }
  }

  private parsePayload(job: OutboxJobMessage): OrderStatusNotificationPayload {
    if (job.payloadVersion !== 1) {
      throw new OutboxJobError('UNSUPPORTED_PAYLOAD_VERSION');
    }
    if (job.jobType !== this.jobType || job.aggregateType !== 'ORDER') {
      throw new OutboxJobError('INVALID_JOB_PAYLOAD');
    }

    const payload = job.payload as Record<string, unknown>;
    const allowedKeys = new Set([
      'statusHistoryId',
      'orderId',
      'userId',
      'orderNumber',
      'previousStatus',
      'newStatus',
    ]);
    if (
      Object.keys(payload).length !== allowedKeys.size ||
      Object.keys(payload).some((key) => !allowedKeys.has(key)) ||
      !isUuid(payload.statusHistoryId) ||
      !isUuid(payload.orderId) ||
      payload.orderId !== job.aggregateId ||
      !isUuid(payload.userId) ||
      typeof payload.orderNumber !== 'string' ||
      payload.orderNumber.trim().length === 0 ||
      payload.orderNumber.length > 32 ||
      typeof payload.previousStatus !== 'string' ||
      !ORDER_STATUSES.has(payload.previousStatus) ||
      typeof payload.newStatus !== 'string' ||
      !ORDER_STATUSES.has(payload.newStatus)
    ) {
      throw new OutboxJobError('INVALID_JOB_PAYLOAD');
    }

    return payload as unknown as OrderStatusNotificationPayload;
  }
}

@Injectable()
export class NotificationOutboxHandlerRegistrar implements OnModuleInit {
  constructor(
    private readonly registry: OutboxHandlerRegistry,
    private readonly handler: OrderStatusNotificationHandler,
  ) {}

  onModuleInit(): void {
    this.registry.register(this.handler);
  }
}

function isUuid(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    )
  );
}
