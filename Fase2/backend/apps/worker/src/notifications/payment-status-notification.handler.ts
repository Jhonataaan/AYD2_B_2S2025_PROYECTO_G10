import { Injectable } from '@nestjs/common';
import {
  PAYMENT_STATUS_NOTIFICATION_JOB_TYPE,
  type PaymentStatusNotificationPayload,
} from '@sgo/contracts';
import {
  OutboxJobError,
  type OutboxJobHandler,
  type OutboxJobMessage,
} from '@sgo/outbox';
import { NotificationDeliveryService } from './notification-delivery.service.js';

const PAYMENT_SOURCE_STATUSES = new Set(['PENDING', 'UNKNOWN']);
const PAYMENT_NOTIFICATION_STATUSES = new Set(['UNKNOWN', 'REJECTED']);

@Injectable()
export class PaymentStatusNotificationHandler implements OutboxJobHandler {
  readonly jobType = PAYMENT_STATUS_NOTIFICATION_JOB_TYPE;

  constructor(
    private readonly notificationDelivery: NotificationDeliveryService,
  ) {}

  async handle(
    job: OutboxJobMessage,
    context: { signal: AbortSignal },
  ): Promise<void> {
    const payload = this.parsePayload(job);
    const message =
      payload.newStatus === 'UNKNOWN'
        ? 'El resultado del pago sigue en verificación; no vuelvas a pagar por ahora.'
        : 'El pago fue rechazado. Revisa los datos o intenta con otro método de pago.';

    await this.notificationDelivery.deliver({
      userId: payload.userId,
      orderId: payload.orderId,
      eventType:
        payload.newStatus === 'UNKNOWN'
          ? 'PAYMENT_STATUS_UNKNOWN'
          : 'PAYMENT_REJECTED',
      payloadVersion: job.payloadVersion,
      template: 'payment-status-updated-v1',
      variables: {
        paymentId: payload.paymentId,
        previousStatus: payload.previousStatus,
        newStatus: payload.newStatus,
        message,
      },
      job,
      signal: context.signal,
    });
  }

  private parsePayload(job: OutboxJobMessage): PaymentStatusNotificationPayload {
    const payload = job.payload;
    const allowedKeys = new Set([
      'paymentId',
      'orderId',
      'userId',
      'previousStatus',
      'newStatus',
    ]);
    if (
      job.payloadVersion !== 1 ||
      job.jobType !== this.jobType ||
      job.aggregateType !== 'PAYMENT' ||
      !isUuid(job.aggregateId) ||
      !hasExactKeys(payload, allowedKeys) ||
      !isUuid(payload.paymentId) ||
      payload.paymentId !== job.aggregateId ||
      !isUuid(payload.orderId) ||
      !isUuid(payload.userId) ||
      typeof payload.previousStatus !== 'string' ||
      !PAYMENT_SOURCE_STATUSES.has(payload.previousStatus) ||
      typeof payload.newStatus !== 'string' ||
      !PAYMENT_NOTIFICATION_STATUSES.has(payload.newStatus) ||
      payload.previousStatus === payload.newStatus
    ) {
      throw new OutboxJobError('INVALID_JOB_PAYLOAD');
    }

    return payload as unknown as PaymentStatusNotificationPayload;
  }
}

function hasExactKeys(
  payload: Record<string, unknown>,
  allowedKeys: ReadonlySet<string>,
): boolean {
  return (
    Object.keys(payload).length === allowedKeys.size &&
    Object.keys(payload).every((key) => allowedKeys.has(key))
  );
}

function isUuid(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    )
  );
}
