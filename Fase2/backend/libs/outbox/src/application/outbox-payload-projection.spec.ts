import { ORDER_PLACED_JOB_TYPE } from '@sgo/contracts/orders/checkout.contracts.js';
import {
  INCIDENT_STATUS_NOTIFICATION_JOB_TYPE,
  ORDER_STATUS_NOTIFICATION_JOB_TYPE,
  PAYMENT_STATUS_NOTIFICATION_JOB_TYPE,
  SHIPMENT_INCIDENT_NOTIFICATION_JOB_TYPE,
} from '@sgo/contracts/notifications/notification.port.js';
import { PAYMENT_RECONCILIATION_JOB_TYPE } from '@sgo/contracts/payments/payment-reconciliation.contracts.js';
import { describe, expect, it } from 'vitest';
import { projectOutboxPayload } from './outbox-payload-projection.js';

const orderId = '5b4680e3-4f17-4c19-a6c0-701f4f16d2be';
const paymentId = '0b5c4a89-4c2d-4a90-9d15-9e6b2c9b4405';
const incidentId = '1838607f-11ac-480a-84c1-8e9c384969b4';
const userId = 'd7733740-cd96-492d-90f2-c5071fc773c5';
const shipmentId = 'd07eb54c-33f4-4c5d-b304-ff1df9a66a81';

describe('projectOutboxPayload', () => {
  it('proyecta solo los campos aprobados de cambios de estado', () => {
    const payload = {
      statusHistoryId: '0279ae1c-83ad-4ad0-b028-ddd7f5601a23',
      orderId,
      userId: 'd7733740-cd96-492d-90f2-c5071fc773c5',
      orderNumber: 'ORD-20260920-1234',
      previousStatus: 'PENDING_PAYMENT',
      newStatus: 'PAID',
    };

    expect(
      projectOutboxPayload(
        ORDER_STATUS_NOTIFICATION_JOB_TYPE,
        1,
        'ORDER',
        orderId,
        payload,
      ),
    ).toEqual({
      statusHistoryId: payload.statusHistoryId,
      orderId,
      orderNumber: payload.orderNumber,
      previousStatus: 'PENDING_PAYMENT',
      newStatus: 'PAID',
    });
  });

  it('proyecta el contrato conocido de orden creada con su total validado', () => {
    const payload = {
      orderId,
      orderNumber: 'ORD-20260920-1234',
      occurredAt: '2026-09-20T12:30:00.000Z',
      total: { amountMinor: 35000, currency: 'GTQ' },
    };

    expect(
      projectOutboxPayload(ORDER_PLACED_JOB_TYPE, 1, 'ORDER', orderId, payload),
    ).toEqual(payload);
  });

  it('proyecta solo los campos no sensibles de la notificación de incidencia', () => {
    const payload = {
      incidentId,
      userId,
      orderId,
      incidentNumber: 'INC-20260923-0001',
      type: 'RETURN',
      status: 'APPROVED',
    };

    expect(
      projectOutboxPayload(
        INCIDENT_STATUS_NOTIFICATION_JOB_TYPE,
        1,
        'INCIDENT',
        incidentId,
        payload,
      ),
    ).toEqual({
      incidentId,
      orderId,
      incidentNumber: payload.incidentNumber,
      type: 'RETURN',
      status: 'APPROVED',
    });
  });

  it('proyecta únicamente los identificadores del trabajo de conciliación', () => {
    const payload = { paymentId, orderId };

    expect(
      projectOutboxPayload(
        PAYMENT_RECONCILIATION_JOB_TYPE,
        1,
        'PAYMENT',
        paymentId,
        payload,
      ),
    ).toEqual(payload);
  });

  it('proyecta el cambio de estado del pago sin exponer el usuario', () => {
    const payload = {
      paymentId,
      orderId,
      userId,
      previousStatus: 'UNKNOWN',
      newStatus: 'REJECTED',
    };

    expect(
      projectOutboxPayload(
        PAYMENT_STATUS_NOTIFICATION_JOB_TYPE,
        1,
        'PAYMENT',
        paymentId,
        payload,
      ),
    ).toEqual({
      paymentId,
      orderId,
      previousStatus: 'UNKNOWN',
      newStatus: 'REJECTED',
    });
  });

  it('oculta tipos y versiones que no tienen una proyección registrada', () => {
    expect(
      projectOutboxPayload('payments.capture.v1', 1, 'ORDER', orderId, {
        accessToken: 'secreto',
      }),
    ).toBeNull();
    expect(
      projectOutboxPayload(
        ORDER_STATUS_NOTIFICATION_JOB_TYPE,
        2,
        'ORDER',
        orderId,
        {},
      ),
    ).toBeNull();
  });

  it('oculta payloads con campos adicionales aunque el contrato conocido sea válido', () => {
    const payload = {
      statusHistoryId: '0279ae1c-83ad-4ad0-b028-ddd7f5601a23',
      orderId,
      userId: 'd7733740-cd96-492d-90f2-c5071fc773c5',
      orderNumber: 'ORD-20260920-1234',
      previousStatus: 'PENDING_PAYMENT',
      newStatus: 'PAID',
      email: 'cliente@example.com',
    };

    expect(
      projectOutboxPayload(
        ORDER_STATUS_NOTIFICATION_JOB_TYPE,
        1,
        'ORDER',
        orderId,
        payload,
      ),
    ).toBeNull();
  });

  it('oculta campos adicionales dentro de objetos anidados', () => {
    expect(
      projectOutboxPayload(ORDER_PLACED_JOB_TYPE, 1, 'ORDER', orderId, {
        orderId,
        orderNumber: 'ORD-20260920-1234',
        occurredAt: '2026-09-20T12:30:00.000Z',
        total: {
          amountMinor: 35000,
          currency: 'GTQ',
          customerEmail: 'cliente@example.com',
        },
      }),
    ).toBeNull();
  });

  it('oculta tipos de incidencia no aprobados y datos agregados al payload', () => {
    const payload = {
      incidentId,
      userId,
      orderId,
      incidentNumber: 'INC-20260923-0001',
      type: 'RETURN',
      status: 'APPROVED',
    };

    expect(
      projectOutboxPayload(
        INCIDENT_STATUS_NOTIFICATION_JOB_TYPE,
        1,
        'INCIDENT',
        incidentId,
        { ...payload, customerEmail: 'cliente@example.com' },
      ),
    ).toBeNull();
    expect(
      projectOutboxPayload(
        INCIDENT_STATUS_NOTIFICATION_JOB_TYPE,
        1,
        'INCIDENT',
        incidentId,
        { ...payload, status: 'INTERNAL_RETRY' },
      ),
    ).toBeNull();
  });

  it('proyecta solo metadatos aprobados de una incidencia de envío', () => {
    const payload = {
      shipmentId,
      orderId,
      userId,
      orderNumber: 'ORD-20260920-1234',
      status: 'INCIDENT',
    };

    expect(
      projectOutboxPayload(
        SHIPMENT_INCIDENT_NOTIFICATION_JOB_TYPE,
        1,
        'SHIPMENT',
        shipmentId,
        payload,
      ),
    ).toEqual({
      shipmentId,
      orderId,
      orderNumber: payload.orderNumber,
      status: 'INCIDENT',
    });
    expect(
      projectOutboxPayload(
        SHIPMENT_INCIDENT_NOTIFICATION_JOB_TYPE,
        1,
        'SHIPMENT',
        shipmentId,
        { ...payload, reason: 'dato interno no autorizado' },
      ),
    ).toBeNull();
  });

  it('oculta payloads malformados o que no coinciden con el agregado', () => {
    expect(
      projectOutboxPayload(ORDER_PLACED_JOB_TYPE, 1, 'ORDER', orderId, {
        orderId,
        orderNumber: 'ORD-20260920-1234',
        occurredAt: 'no-es-fecha',
        total: { amountMinor: -1, currency: 'GTQ' },
      }),
    ).toBeNull();
    expect(
      projectOutboxPayload(
        ORDER_STATUS_NOTIFICATION_JOB_TYPE,
        1,
        'ORDER',
        orderId,
        {
          statusHistoryId: '0279ae1c-83ad-4ad0-b028-ddd7f5601a23',
          orderId: 'd7733740-cd96-492d-90f2-c5071fc773c5',
          userId: '1cf4c0a0-46d3-47c6-a431-df5ba3b3266e',
          orderNumber: 'ORD-20260920-1234',
          previousStatus: 'PENDING_PAYMENT',
          newStatus: 'PAID',
        },
      ),
    ).toBeNull();
    expect(
      projectOutboxPayload(
        PAYMENT_RECONCILIATION_JOB_TYPE,
        1,
        'PAYMENT',
        paymentId,
        { paymentId, orderId, paymentToken: 'no-exponer' },
      ),
    ).toBeNull();
    expect(
      projectOutboxPayload(
        PAYMENT_RECONCILIATION_JOB_TYPE,
        1,
        'ORDER',
        paymentId,
        { paymentId, orderId },
      ),
    ).toBeNull();
  });
});
