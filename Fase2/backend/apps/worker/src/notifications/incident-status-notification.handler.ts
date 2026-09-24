import { Injectable } from '@nestjs/common';
import type { IncidentStatusNotificationPayload } from '@sgo/contracts';
import { INCIDENT_STATUS_NOTIFICATION_JOB_TYPE } from '@sgo/contracts';
import {
  OutboxJobError,
  type OutboxJobHandler,
  type OutboxJobMessage,
} from '@sgo/outbox';
import { NotificationDeliveryService } from './notification-delivery.service.js';

const INCIDENT_TYPES = new Set(['CHANGE', 'RETURN', 'DELIVERY_CHANGE']);
const INCIDENT_STATUSES = new Set([
  'REPORTED',
  'APPROVED',
  'REJECTED',
  'PROCESSED',
  'COMPENSATING_PENDING',
  'CANCELLED',
]);

@Injectable()
export class IncidentStatusNotificationHandler implements OutboxJobHandler {
  readonly jobType = INCIDENT_STATUS_NOTIFICATION_JOB_TYPE;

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
      eventType: `INCIDENT_${payload.status}`,
      payloadVersion: job.payloadVersion,
      template: 'incident-status-updated-v1',
      variables: {
        incidentNumber: payload.incidentNumber,
        type: payload.type,
        status: payload.status,
      },
      job,
      signal: context.signal,
    });
  }

  private parsePayload(
    job: OutboxJobMessage,
  ): IncidentStatusNotificationPayload {
    if (job.payloadVersion !== 1) {
      throw new OutboxJobError('UNSUPPORTED_PAYLOAD_VERSION');
    }
    if (job.jobType !== this.jobType || job.aggregateType !== 'INCIDENT') {
      throw new OutboxJobError('INVALID_JOB_PAYLOAD');
    }

    const payload = job.payload;
    const allowedKeys = new Set([
      'incidentId',
      'userId',
      'orderId',
      'incidentNumber',
      'type',
      'status',
    ]);
    if (
      Object.keys(payload).length !== allowedKeys.size ||
      Object.keys(payload).some((key) => !allowedKeys.has(key)) ||
      !isUuid(payload.incidentId) ||
      payload.incidentId !== job.aggregateId ||
      !isUuid(payload.userId) ||
      !isUuid(payload.orderId) ||
      !isIncidentNumber(payload.incidentNumber) ||
      typeof payload.type !== 'string' ||
      !INCIDENT_TYPES.has(payload.type) ||
      typeof payload.status !== 'string' ||
      !INCIDENT_STATUSES.has(payload.status)
    ) {
      throw new OutboxJobError('INVALID_JOB_PAYLOAD');
    }

    return payload as unknown as IncidentStatusNotificationPayload;
  }
}

function isIncidentNumber(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 64 &&
    /^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(value)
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
