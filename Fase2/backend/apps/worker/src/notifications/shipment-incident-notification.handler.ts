import { Injectable } from '@nestjs/common';
import {
  SHIPMENT_INCIDENT_NOTIFICATION_JOB_TYPE,
  type ShipmentIncidentNotificationPayload,
} from '@sgo/contracts';
import {
  OutboxJobError,
  type OutboxJobHandler,
  type OutboxJobMessage,
} from '@sgo/outbox';
import { NotificationDeliveryService } from './notification-delivery.service.js';

@Injectable()
export class ShipmentIncidentNotificationHandler implements OutboxJobHandler {
  readonly jobType = SHIPMENT_INCIDENT_NOTIFICATION_JOB_TYPE;

  constructor(
    private readonly notificationDelivery: NotificationDeliveryService,
  ) {}

  async handle(
    job: OutboxJobMessage,
    context: { signal: AbortSignal },
  ): Promise<void> {
    const payload = parsePayload(job);

    await this.notificationDelivery.deliver({
      userId: payload.userId,
      orderId: payload.orderId,
      eventType: 'SHIPMENT_INCIDENT_REPORTED',
      payloadVersion: job.payloadVersion,
      template: 'shipment-incident-reported-v1',
      variables: { orderNumber: payload.orderNumber },
      job,
      signal: context.signal,
    });
  }
}

function parsePayload(
  job: OutboxJobMessage,
): ShipmentIncidentNotificationPayload {
  if (job.payloadVersion !== 1) {
    throw new OutboxJobError('UNSUPPORTED_PAYLOAD_VERSION');
  }
  if (
    job.jobType !== SHIPMENT_INCIDENT_NOTIFICATION_JOB_TYPE ||
    job.aggregateType !== 'SHIPMENT'
  ) {
    throw new OutboxJobError('INVALID_JOB_PAYLOAD');
  }

  const payload = job.payload;
  const expectedKeys = new Set([
    'shipmentId',
    'orderId',
    'userId',
    'orderNumber',
    'status',
  ]);
  if (
    Object.keys(payload).length !== expectedKeys.size ||
    Object.keys(payload).some((key) => !expectedKeys.has(key)) ||
    !isUuid(payload.shipmentId) ||
    payload.shipmentId !== job.aggregateId ||
    !isUuid(payload.orderId) ||
    !isUuid(payload.userId) ||
    typeof payload.orderNumber !== 'string' ||
    !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(payload.orderNumber) ||
    payload.status !== 'INCIDENT'
  ) {
    throw new OutboxJobError('INVALID_JOB_PAYLOAD');
  }

  return payload as unknown as ShipmentIncidentNotificationPayload;
}

function isUuid(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    )
  );
}
