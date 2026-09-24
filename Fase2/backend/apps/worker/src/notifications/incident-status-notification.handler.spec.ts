import { describe, expect, it, vi } from 'vitest';
import { OutboxJobError, type OutboxJobMessage } from '@sgo/outbox';
import { IncidentStatusNotificationHandler } from './incident-status-notification.handler.js';
import type { NotificationDeliveryService } from './notification-delivery.service.js';

const payload = {
  incidentId: '00000000-0000-4000-8000-000000000001',
  userId: '00000000-0000-4000-8000-000000000002',
  orderId: '00000000-0000-4000-8000-000000000003',
  incidentNumber: 'INC-20260923-0001',
  type: 'RETURN',
  status: 'APPROVED',
};

const job: OutboxJobMessage = {
  id: '00000000-0000-4000-8000-000000000004',
  jobType: 'notifications.incident-status.v1',
  aggregateType: 'INCIDENT',
  aggregateId: payload.incidentId,
  payloadVersion: 1,
  payload,
  deduplicationKey: `notification-incident-${payload.incidentId}-${payload.status}`,
  correlationId: 'correlation-1',
  attemptCount: 1,
  attemptsInCycle: 1,
};

describe('IncidentStatusNotificationHandler', () => {
  it('envía al servicio compartido únicamente los datos aprobados del evento', async () => {
    const deliver = vi.fn().mockResolvedValue(undefined);
    const handler = new IncidentStatusNotificationHandler({
      deliver,
    } as unknown as NotificationDeliveryService);
    const signal = new AbortController().signal;

    await handler.handle(job, { signal });

    expect(deliver).toHaveBeenCalledWith({
      userId: payload.userId,
      orderId: payload.orderId,
      eventType: 'INCIDENT_APPROVED',
      payloadVersion: 1,
      template: 'incident-status-updated-v1',
      variables: {
        incidentNumber: payload.incidentNumber,
        type: payload.type,
        status: payload.status,
      },
      job,
      signal,
    });
  });

  it('rechaza payloads con datos adicionales antes de iniciar la entrega', async () => {
    const deliver = vi.fn();
    const handler = new IncidentStatusNotificationHandler({
      deliver,
    } as unknown as NotificationDeliveryService);

    await expect(
      handler.handle(
        { ...job, payload: { ...payload, reason: 'dato privado' } },
        { signal: new AbortController().signal },
      ),
    ).rejects.toMatchObject({ code: 'INVALID_JOB_PAYLOAD' });

    expect(deliver).not.toHaveBeenCalled();
  });

  it('rechaza versiones de payload no compatibles', async () => {
    const handler = new IncidentStatusNotificationHandler({
      deliver: vi.fn(),
    } as unknown as NotificationDeliveryService);

    await expect(
      handler.handle(
        { ...job, payloadVersion: 2 },
        { signal: new AbortController().signal },
      ),
    ).rejects.toBeInstanceOf(OutboxJobError);
  });
});
