import { describe, expect, it, vi } from 'vitest';
import type {
  IdentityContactReader,
  IdentityNotificationContact,
} from '@sgo/identity';
import type { NotificationDeliveryStore } from '@sgo/notifications';
import type {
  NotificationPort,
  OrderStatusNotificationPayload,
} from '@sgo/contracts';
import { OutboxJobError, type OutboxJobMessage } from '@sgo/outbox';
import type { OutboxWorkerOptions } from '../outbox/outbox-worker.options.js';
import {
  NotificationOutboxHandlerRegistrar,
  OrderStatusNotificationHandler,
} from './order-status-notification.handler.js';
import { NotificationDeliveryService } from './notification-delivery.service.js';
import { IncidentStatusNotificationHandler } from './incident-status-notification.handler.js';
import { ShipmentIncidentNotificationHandler } from './shipment-incident-notification.handler.js';
import { PaymentStatusNotificationHandler } from './payment-status-notification.handler.js';
import type { OutboxHandlerRegistry } from '@sgo/outbox';

const payload: OrderStatusNotificationPayload = {
  statusHistoryId: '00000000-0000-4000-8000-000000000001',
  orderId: '00000000-0000-4000-8000-000000000002',
  userId: '00000000-0000-4000-8000-000000000003',
  orderNumber: 'ORD-20260920-ABCD12',
  previousStatus: 'PAID',
  newStatus: 'CONFIRMED',
};

const job: OutboxJobMessage = {
  id: '00000000-0000-4000-8000-000000000004',
  jobType: 'notifications.order-status.v1',
  aggregateType: 'ORDER',
  aggregateId: payload.orderId,
  payloadVersion: 1,
  payload,
  deduplicationKey: 'order-status-history:00000000-0000-4000-8000-000000000001',
  correlationId: 'correlation-1',
  attemptCount: 1,
  attemptsInCycle: 1,
};

const contact: IdentityNotificationContact = {
  userId: payload.userId,
  email: 'client@example.com',
  phone: '+50255551234',
};

const preferences = {
  emailEnabled: true,
  smsEnabled: true,
  pushEnabled: true,
};

const options: OutboxWorkerOptions = {
  pollIntervalMs: 1_000,
  shutdownTimeoutMs: 30_000,
  batchSize: 10,
  leaseDurationMs: 60_000,
  maxAttempts: 3,
  retryBaseDelayMs: 1_000,
  retryMaxDelayMs: 60_000,
};

function makeHandler(overrides?: {
  contact?: IdentityNotificationContact | null;
  preferences?: typeof preferences;
  send?: ReturnType<typeof vi.fn>;
  beginAttempt?: ReturnType<typeof vi.fn>;
}) {
  const store = {
    findPreferences: vi
      .fn()
      .mockResolvedValue(overrides?.preferences ?? preferences),
    beginAttempt: overrides?.beginAttempt ?? vi.fn().mockResolvedValue(false),
    markSent: vi.fn().mockResolvedValue(undefined),
    markFailed: vi.fn().mockResolvedValue(undefined),
    markRecipientUnavailable: vi.fn().mockResolvedValue(undefined),
  };
  const notificationPort = {
    send: overrides?.send ?? vi.fn().mockResolvedValue(undefined),
  };
  const identityContactReader = {
    findNotificationContact: vi
      .fn()
      .mockResolvedValue(overrides?.contact ?? contact),
  };
  const deliveryService = new NotificationDeliveryService(
    store as unknown as NotificationDeliveryStore,
    identityContactReader as unknown as IdentityContactReader,
    notificationPort as unknown as NotificationPort,
    options,
  );
  const handler = new OrderStatusNotificationHandler(deliveryService);

  return { handler, store, notificationPort };
}

describe('OrderStatusNotificationHandler', () => {
  it('delivers each enabled channel with a stable key per job and channel', async () => {
    const { handler, store, notificationPort } = makeHandler();

    await handler.handle(job, { signal: new AbortController().signal });

    expect(store.findPreferences).toHaveBeenCalledWith(payload.userId);
    expect(notificationPort.send).toHaveBeenCalledTimes(3);
    expect(notificationPort.send).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ channel: 'EMAIL', recipient: contact.email }),
      expect.objectContaining({
        idempotencyKey: `notification:${job.id}:EMAIL`,
        correlationId: job.correlationId,
      }),
    );
    expect(notificationPort.send).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ channel: 'SMS', recipient: contact.phone }),
      expect.objectContaining({ idempotencyKey: `notification:${job.id}:SMS` }),
    );
    expect(notificationPort.send).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({ channel: 'PUSH', recipient: contact.userId }),
      expect.objectContaining({
        idempotencyKey: `notification:${job.id}:PUSH`,
      }),
    );
    expect(store.beginAttempt).toHaveBeenCalledTimes(3);
    expect(store.markSent).toHaveBeenCalledTimes(3);
  });

  it('continues other channels and retries only the failed channel', async () => {
    const send = vi
      .fn()
      .mockRejectedValueOnce(new OutboxJobError('PROVIDER_TIMEOUT'))
      .mockResolvedValue(undefined);
    const beginAttempt = vi
      .fn()
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(true);
    const { handler, store } = makeHandler({ send, beginAttempt });

    await expect(
      handler.handle(job, { signal: new AbortController().signal }),
    ).rejects.toMatchObject({ code: 'PROVIDER_TIMEOUT' });

    expect(send).toHaveBeenCalledTimes(3);
    expect(store.markFailed).toHaveBeenCalledWith(
      `notification:${job.id}:EMAIL`,
      'PENDING',
      'PROVIDER_TIMEOUT',
    );

    await handler.handle(job, { signal: new AbortController().signal });

    expect(send).toHaveBeenCalledTimes(4);
    expect(send).toHaveBeenNthCalledWith(
      4,
      expect.objectContaining({ channel: 'EMAIL' }),
      expect.objectContaining({
        idempotencyKey: `notification:${job.id}:EMAIL`,
      }),
    );
    expect(store.markSent).toHaveBeenCalledTimes(3);
  });

  it('marks the channel failed on the last retry in the current cycle', async () => {
    const send = vi
      .fn()
      .mockRejectedValue(new OutboxJobError('PROVIDER_TIMEOUT'));
    const { handler, store } = makeHandler({ send });

    await expect(
      handler.handle(
        { ...job, attemptsInCycle: options.maxAttempts },
        { signal: new AbortController().signal },
      ),
    ).rejects.toMatchObject({ code: 'PROVIDER_TIMEOUT' });

    expect(store.markFailed).toHaveBeenCalledWith(
      `notification:${job.id}:EMAIL`,
      'FAILED',
      'PROVIDER_TIMEOUT',
    );
  });

  it('records an enabled SMS channel as failed without a phone, then continues', async () => {
    const smsOnlyContact = {
      ...contact,
      phone: null,
    };
    const smsOnlyPreferences = {
      emailEnabled: false,
      smsEnabled: true,
      pushEnabled: false,
    };
    const { handler, store, notificationPort } = makeHandler({
      contact: smsOnlyContact,
      preferences: smsOnlyPreferences,
    });

    await handler.handle(job, { signal: new AbortController().signal });

    expect(store.markRecipientUnavailable).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: 'SMS',
        deduplicationKey: `notification:${job.id}:SMS`,
      }),
    );
    expect(store.beginAttempt).not.toHaveBeenCalled();
    expect(notificationPort.send).not.toHaveBeenCalled();
  });

  it('rejects unknown payload fields before any delivery attempt', async () => {
    const { handler, store, notificationPort } = makeHandler();

    await expect(
      handler.handle(
        { ...job, payload: { ...payload, recipient: 'private@example.com' } },
        { signal: new AbortController().signal },
      ),
    ).rejects.toMatchObject({ code: 'INVALID_JOB_PAYLOAD' });

    expect(store.findPreferences).not.toHaveBeenCalled();
    expect(notificationPort.send).not.toHaveBeenCalled();
  });

  it('registers before the Outbox registry seals at application bootstrap', () => {
    const handler = {
      jobType: 'notifications.order-status.v1',
      handle: vi.fn(),
    };
    const incidentHandler = {
      jobType: 'notifications.incident-status.v1',
      handle: vi.fn(),
    };
    const shipmentIncidentHandler = {
      jobType: 'notifications.shipment-incident.v1',
      handle: vi.fn(),
    };
    const paymentStatusHandler = {
      jobType: 'notifications.payment-status.v1',
      handle: vi.fn(),
    };
    const registry = { register: vi.fn() };
    const registrar = new NotificationOutboxHandlerRegistrar(
      registry as unknown as OutboxHandlerRegistry,
      handler as unknown as OrderStatusNotificationHandler,
      incidentHandler as unknown as IncidentStatusNotificationHandler,
      shipmentIncidentHandler as unknown as ShipmentIncidentNotificationHandler,
      paymentStatusHandler as unknown as PaymentStatusNotificationHandler,
    );

    registrar.onModuleInit();

    expect(registry.register).toHaveBeenNthCalledWith(1, handler);
    expect(registry.register).toHaveBeenNthCalledWith(2, incidentHandler);
    expect(registry.register).toHaveBeenNthCalledWith(3, shipmentIncidentHandler);
    expect(registry.register).toHaveBeenNthCalledWith(4, paymentStatusHandler);
  });
});
