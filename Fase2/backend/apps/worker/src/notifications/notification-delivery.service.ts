import { Inject, Injectable } from '@nestjs/common';
import {
  IdentityContactReader,
  type IdentityNotificationContact,
} from '@sgo/identity';
import {
  NotificationDeliveryStore,
  type NotificationHistoryAttempt,
} from '@sgo/notifications';
import type { NotificationChannel, NotificationPort } from '@sgo/contracts';
import { NOTIFICATION_CHANNELS, NOTIFICATION_PORT } from '@sgo/contracts';
import { OutboxJobError, type OutboxJobMessage } from '@sgo/outbox';
import type { OutboxWorkerOptions } from '../outbox/outbox-worker.options.js';
import { OUTBOX_WORKER_OPTIONS } from '../outbox/outbox-worker.options.js';

export interface NotificationDeliveryRequest {
  userId: string;
  orderId: string;
  eventType: string;
  payloadVersion: number;
  template: string;
  variables: Record<string, string>;
  job: Pick<OutboxJobMessage, 'id' | 'correlationId' | 'attemptsInCycle'>;
  signal: AbortSignal;
}

@Injectable()
export class NotificationDeliveryService {
  constructor(
    private readonly deliveryStore: NotificationDeliveryStore,
    private readonly identityContactReader: IdentityContactReader,
    @Inject(NOTIFICATION_PORT)
    private readonly notificationPort: NotificationPort,
    @Inject(OUTBOX_WORKER_OPTIONS)
    private readonly workerOptions: OutboxWorkerOptions,
  ) {}

  async deliver(request: NotificationDeliveryRequest): Promise<void> {
    const [contact, preferences] = await Promise.all([
      this.identityContactReader.findNotificationContact(request.userId),
      this.deliveryStore.findPreferences(request.userId),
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
      if (request.signal.aborted) {
        throw new OutboxJobError('PROVIDER_UNAVAILABLE');
      }
      if (!enabledByChannel[channel]) continue;

      const idempotencyKey = `notification:${request.job.id}:${channel}`;
      const attempt: NotificationHistoryAttempt = {
        userId: request.userId,
        orderId: request.orderId,
        outboxJobId: request.job.id,
        deduplicationKey: idempotencyKey,
        eventType: request.eventType,
        channel,
        payloadVersion: request.payloadVersion,
        correlationId: request.job.correlationId,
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
            template: request.template,
            variables: request.variables,
          },
          {
            correlationId: request.job.correlationId ?? request.job.id,
            idempotencyKey,
            signal: request.signal,
          },
        );
      } catch (error) {
        if (request.signal.aborted) {
          throw error instanceof OutboxJobError
            ? error
            : new OutboxJobError('PROVIDER_UNAVAILABLE');
        }

        const safeError =
          error instanceof OutboxJobError
            ? error
            : new OutboxJobError('PROVIDER_UNAVAILABLE');
        const finalFailure =
          request.job.attemptsInCycle >= this.workerOptions.maxAttempts;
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
        return recipient.userId;
    }
  }
}
