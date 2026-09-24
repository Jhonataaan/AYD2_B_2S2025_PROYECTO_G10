import { describe, expect, it, vi } from 'vitest';
import {
  SHIPMENT_INCIDENT_NOTIFICATION_JOB_TYPE,
  type ShipmentIncidentNotificationPayload,
} from '@sgo/contracts';
import { OutboxJobError, type OutboxJobMessage } from '@sgo/outbox';
import { NotificationDeliveryService } from './notification-delivery.service.js';
import { ShipmentIncidentNotificationHandler } from './shipment-incident-notification.handler.js';

const payload: ShipmentIncidentNotificationPayload = {
  shipmentId: '00000000-0000-4000-8000-000000000001',
  orderId: '00000000-0000-4000-8000-000000000002',
  userId: '00000000-0000-4000-8000-000000000003',
  orderNumber: 'ORD-20260920-ABCD12',
  status: 'INCIDENT',
};

const job: OutboxJobMessage = {
  id: '00000000-0000-4000-8000-000000000004',
  jobType: SHIPMENT_INCIDENT_NOTIFICATION_JOB_TYPE,
  aggregateType: 'SHIPMENT',
  aggregateId: payload.shipmentId,
  payloadVersion: 1,
  payload,
  deduplicationKey: 'shipment-incident:event-1',
  correlationId: 'logiexpress:event-1',
  attemptCount: 1,
  attemptsInCycle: 1,
};

describe('ShipmentIncidentNotificationHandler', () => {
  it('envía una notificación segura de incidencia de envío', async () => {
    const delivery = { deliver: vi.fn().mockResolvedValue(undefined) };
    const handler = new ShipmentIncidentNotificationHandler(
      delivery as unknown as NotificationDeliveryService,
    );

    await handler.handle(job, { signal: new AbortController().signal });

    expect(delivery.deliver).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: payload.userId,
        orderId: payload.orderId,
        eventType: 'SHIPMENT_INCIDENT_REPORTED',
        template: 'shipment-incident-reported-v1',
        variables: { orderNumber: payload.orderNumber },
      }),
    );
  });

  it('rechaza payloads con campos adicionales o estados no permitidos', async () => {
    const handler = new ShipmentIncidentNotificationHandler({
      deliver: vi.fn(),
    } as unknown as NotificationDeliveryService);

    await expect(
      handler.handle(
        { ...job, payload: { ...payload, reason: 'detalle privado' } },
        { signal: new AbortController().signal },
      ),
    ).rejects.toThrow(OutboxJobError);
    await expect(
      handler.handle(
        { ...job, payload: { ...payload, status: 'DELIVERED' } },
        { signal: new AbortController().signal },
      ),
    ).rejects.toThrow(OutboxJobError);
  });
});
