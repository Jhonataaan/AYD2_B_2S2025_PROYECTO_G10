import { Injectable, type OnModuleInit } from '@nestjs/common';
import {
  type OrderStatusNotificationPayload,
  ORDER_STATUS_NOTIFICATION_JOB_TYPE,
} from '@sgo/contracts';
import {
  OutboxHandlerRegistry,
  OutboxJobError,
  type OutboxJobHandler,
  type OutboxJobMessage,
} from '@sgo/outbox';
import { IncidentStatusNotificationHandler } from './incident-status-notification.handler.js';
import { ShipmentIncidentNotificationHandler } from './shipment-incident-notification.handler.js';
import { PaymentStatusNotificationHandler } from './payment-status-notification.handler.js';
import { NotificationDeliveryService } from './notification-delivery.service.js';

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
  readonly jobType = ORDER_STATUS_NOTIFICATION_JOB_TYPE;

  constructor(
    private readonly notificationDelivery: NotificationDeliveryService,
  ) {}

  async handle(
    job: OutboxJobMessage,
    context: { signal: AbortSignal },
  ): Promise<void> {
    const payload = this.parsePayload(job);

    await this.notificationDelivery.deliver({
      userId: payload.userId,
      orderId: payload.orderId,
      eventType: 'ORDER_STATUS_CHANGED',
      payloadVersion: job.payloadVersion,
      template: 'order-status-updated-v1',
      variables: {
        orderNumber: payload.orderNumber,
        previousStatus: payload.previousStatus,
        newStatus: payload.newStatus,
      },
      job,
      signal: context.signal,
    });
  }

  private parsePayload(job: OutboxJobMessage): OrderStatusNotificationPayload {
    if (job.payloadVersion !== 1) {
      throw new OutboxJobError('UNSUPPORTED_PAYLOAD_VERSION');
    }
    if (job.jobType !== this.jobType || job.aggregateType !== 'ORDER') {
      throw new OutboxJobError('INVALID_JOB_PAYLOAD');
    }

    const payload = job.payload;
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
    private readonly orderStatusHandler: OrderStatusNotificationHandler,
    private readonly incidentStatusHandler: IncidentStatusNotificationHandler,
    private readonly shipmentIncidentHandler: ShipmentIncidentNotificationHandler,
    private readonly paymentStatusHandler: PaymentStatusNotificationHandler,
  ) {}

  onModuleInit(): void {
    this.registry.register(this.orderStatusHandler);
    this.registry.register(this.incidentStatusHandler);
    this.registry.register(this.shipmentIncidentHandler);
    this.registry.register(this.paymentStatusHandler);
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
