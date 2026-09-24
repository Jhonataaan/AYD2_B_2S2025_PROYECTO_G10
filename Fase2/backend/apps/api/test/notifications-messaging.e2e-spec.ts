import { randomUUID } from 'node:crypto';
import type { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { CartUseCases } from '../src/cart/application/ports/cart-use-cases.port.js';
import { OrdersService } from '../src/orders/application/orders.service.js';
import { OutboxJobDispatcher } from '../../worker/src/outbox/outbox-job-dispatcher.service.js';
import type { OutboxWorkerOptions } from '../../worker/src/outbox/outbox-worker.options.js';
import { OrderStatusNotificationHandler } from '../../worker/src/notifications/order-status-notification.handler.js';
import { NotificationDeliveryService } from '../../worker/src/notifications/notification-delivery.service.js';
import { IncidentStatusNotificationHandler } from '../../worker/src/notifications/incident-status-notification.handler.js';
import { ShipmentIncidentNotificationHandler } from '../../worker/src/notifications/shipment-incident-notification.handler.js';
import { MessagingHttpAdapter } from '../../worker/src/notifications/messaging-http.adapter.js';
import { SHIPMENT_INCIDENT_NOTIFICATION_JOB_TYPE } from '@sgo/contracts';
import { createDatabaseOptions } from '@sgo/database';
import {
  CustomerEntity,
  IdentityContactReader,
  UserEntity,
} from '@sgo/identity';
import {
  NotificationDeliveryStore,
  NotificationPreferenceEntity,
} from '@sgo/notifications';
import {
  OutboxHandlerRegistry,
  OutboxService,
  OutboxWorkerStore,
} from '@sgo/outbox';

/**
 * Verifica el flujo productivo de cambio de estado hasta el simulador
 * Messaging. Solo se ejecuta en el entorno aislado de Compose.
 */
const integrationDescribe =
  process.env.RUN_OUTBOX_POSTGRES_E2E === 'true' &&
  process.env.RUN_MESSAGING_INTEGRATION_E2E === 'true'
    ? describe
    : describe.skip;

const MESSAGING_URL = process.env.MESSAGING_BASE_URL ?? 'http://messaging:3000';

const workerOptions: OutboxWorkerOptions = {
  pollIntervalMs: 1_000,
  shutdownTimeoutMs: 30_000,
  batchSize: 10,
  leaseDurationMs: 60_000,
  maxAttempts: 3,
  retryBaseDelayMs: 1,
  retryMaxDelayMs: 10,
};

interface OrderFixture {
  orderId: string;
  orderNumber: string;
}

integrationDescribe('Notificaciones de orden de extremo a extremo', () => {
  let dataSource: DataSource;
  let dispatcher: OutboxJobDispatcher;
  let orders: OrdersService;
  const userId = randomUUID();
  const customerId = randomUUID();
  const orderIds: string[] = [];
  const incidentIds: string[] = [];
  const shipmentIds: string[] = [];

  beforeAll(async () => {
    if (
      process.env.DB_HOST !== 'postgres-outbox-test' ||
      process.env.DB_NAME !== 'sgo_outbox_test' ||
      process.env.DB_USER !== 'sgo_test'
    ) {
      throw new Error(
        'Se rechazan las pruebas de notificaciones sin la base dedicada postgres-outbox-test.',
      );
    }

    dataSource = new DataSource({
      ...createDatabaseOptions({
        ...process.env,
        DATABASE_URL: undefined,
        DB_HOST: 'postgres-outbox-test',
        DB_PORT: '5432',
        DB_USER: 'sgo_test',
        DB_PASSWORD: 'outbox_test_only',
        DB_NAME: 'sgo_outbox_test',
        DB_SSL: 'false',
      }),
      entities: [UserEntity, CustomerEntity, NotificationPreferenceEntity],
    });
    await dataSource.initialize();
    await dataSource.runMigrations({ transaction: 'all' });

    await dataSource.query(
      `INSERT INTO "identity"."users"
        ("id", "email", "password_hash", "full_name", "channel")
       VALUES ($1, $2, 'no-usado', 'Cliente de notificaciones E2E', 'WEB')`,
      [userId, `notificaciones-${userId}@example.com`],
    );
    await dataSource.query(
      `INSERT INTO "identity"."customers"
        ("id", "user_id", "nit", "cui", "phone", "address")
       VALUES ($1, $2, 'CF', NULL, NULL, NULL)`,
      [customerId, userId],
    );
    // Aísla este escenario de trabajos de notificación que dejen otras suites.
    await dataSource.query(
      `DELETE FROM "integration"."outbox_jobs"
       WHERE "job_type" IN (
         'notifications.order-status.v1',
         'notifications.incident-status.v1',
         'notifications.shipment-incident.v1'
       )`,
    );

    const cartUseCases = {
      clearCart: async () => undefined,
    } as unknown as CartUseCases;
    orders = new OrdersService(dataSource, cartUseCases, new OutboxService());

    const config = {
      get: (key: string, fallback?: unknown) => {
        if (key === 'MESSAGING_BASE_URL') return MESSAGING_URL;
        if (key === 'MESSAGING_REQUEST_TIMEOUT_MS') return 2_000;
        return fallback;
      },
    } as unknown as ConfigService;
    const notificationDelivery = new NotificationDeliveryService(
      new NotificationDeliveryStore(
        dataSource,
        dataSource.getRepository(NotificationPreferenceEntity),
      ),
      new IdentityContactReader(
        dataSource.getRepository(UserEntity),
        dataSource.getRepository(CustomerEntity),
      ),
      new MessagingHttpAdapter(config),
      workerOptions,
    );
    const handler = new OrderStatusNotificationHandler(notificationDelivery);
    const registry = new OutboxHandlerRegistry();
    registry.register(handler);
    registry.register(
      new IncidentStatusNotificationHandler(notificationDelivery),
    );
    registry.register(new ShipmentIncidentNotificationHandler(notificationDelivery));
    dispatcher = new OutboxJobDispatcher(
      new OutboxWorkerStore(dataSource),
      registry,
      workerOptions,
    );
  }, 60_000);

  const createConfirmedOrder = async (): Promise<OrderFixture> => {
    const orderId = randomUUID();
    const orderNumber = `ORD-NOTIFY-${orderId.slice(0, 8)}`;
    await dataSource.query(
      `INSERT INTO "orders"."orders"
        ("id", "order_number", "customer_id", "channel", "total_amount",
         "total_currency", "status")
       VALUES ($1, $2, $3, 'WEB', 100.00, 'GTQ', 'CONFIRMED')`,
      [orderId, orderNumber, userId],
    );
    await dataSource.query(
      `INSERT INTO "orders"."order_status_history"
        ("id", "order_id", "previous_status", "new_status", "actor_id",
         "actor_role", "reason", "correlation_id")
       VALUES ($1, $2, NULL, 'CONFIRMED', $3, 'SYSTEM', 'Estado inicial E2E', $4)`,
      [randomUUID(), orderId, userId, randomUUID()],
    );
    orderIds.push(orderId);
    return { orderId, orderNumber };
  };

  const setScenario = async (body: Record<string, unknown>): Promise<void> => {
    const response = await fetch(`${MESSAGING_URL}/__admin/scenario`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    expect(response.status).toBe(200);
  };

  const findJob = async (orderId: string) => {
    const jobs = (await dataSource.query(
      `SELECT "id", "status" FROM "integration"."outbox_jobs"
       WHERE "aggregate_id" = $1 AND "job_type" = 'notifications.order-status.v1'`,
      [orderId],
    )) as Array<{ id: string; status: string }>;
    expect(jobs).toHaveLength(1);
    return jobs[0];
  };

  const findIncidentJob = async (incidentId: string) => {
    const jobs = (await dataSource.query(
      `SELECT "id", "status" FROM "integration"."outbox_jobs"
       WHERE "aggregate_id" = $1
         AND "job_type" = 'notifications.incident-status.v1'`,
      [incidentId],
    )) as Array<{ id: string; status: string }>;
    expect(jobs).toHaveLength(1);
    return jobs[0];
  };

  const findShipmentIncidentJob = async (shipmentId: string) => {
    const jobs = (await dataSource.query(
      `SELECT "id", "status" FROM "integration"."outbox_jobs"
       WHERE "aggregate_id" = $1
         AND "job_type" = 'notifications.shipment-incident.v1'`,
      [shipmentId],
    )) as Array<{ id: string; status: string }>;
    expect(jobs).toHaveLength(1);
    return jobs[0];
  };

  const makeRetryReady = async (jobId: string): Promise<void> => {
    await dataSource.query(
      `UPDATE "integration"."outbox_jobs"
       SET "next_attempt_at" = clock_timestamp()
       WHERE "id" = $1`,
      [jobId],
    );
  };

  afterEach(async () => {
    await fetch(`${MESSAGING_URL}/__admin/reset`, { method: 'POST' });
  });

  afterAll(async () => {
    if (!dataSource?.isInitialized) return;

    if (orderIds.length > 0) {
      await dataSource.query(
        `DELETE FROM "notifications"."notification_history"
         WHERE "order_id" = ANY($1::uuid[])`,
        [orderIds],
      );
      await dataSource.query(
        `DELETE FROM "integration"."outbox_jobs"
         WHERE "aggregate_id" = ANY($1::text[])`,
        [[...orderIds, ...incidentIds, ...shipmentIds]],
      );
      await dataSource.query(
        `DELETE FROM "orders"."orders" WHERE "id" = ANY($1::uuid[])`,
        [orderIds],
      );
    }
    await dataSource.query(
      `DELETE FROM "identity"."customers" WHERE "id" = $1`,
      [customerId],
    );
    await dataSource.query(`DELETE FROM "identity"."users" WHERE "id" = $1`, [
      userId,
    ]);
    await dataSource.destroy();
  });

  it('publica, procesa y deduplica una notificación de cambio de estado', async () => {
    const fixture = await createConfirmedOrder();
    const correlationId = randomUUID();
    await orders.transitionOrderStatus(
      fixture.orderId,
      'PREPARING',
      { actorId: userId, correlationId },
      'Avance de preparación E2E',
    );

    const job = await findJob(fixture.orderId);
    expect(job.status).toBe('PENDING');

    await expect(dispatcher.processBatch()).resolves.toBe(1);
    await expect(dispatcher.processBatch()).resolves.toBe(0);

    const [storedJob] = (await dataSource.query(
      `SELECT "status", "attempt_count" FROM "integration"."outbox_jobs"
       WHERE "id" = $1`,
      [job.id],
    )) as Array<{ status: string; attempt_count: number }>;
    expect(storedJob).toMatchObject({ status: 'SUCCESS', attempt_count: 1 });

    const history = (await dataSource.query(
      `SELECT "status", "attempt_count", "channel", "correlation_id"
       FROM "notifications"."notification_history"
       WHERE "order_id" = $1`,
      [fixture.orderId],
    )) as Array<Record<string, unknown>>;
    expect(history).toEqual([
      expect.objectContaining({
        status: 'SENT',
        attempt_count: 1,
        channel: 'EMAIL',
        correlation_id: correlationId,
      }),
    ]);

    const providerResponse = await fetch(
      `${MESSAGING_URL}/messages?channel=EMAIL`,
    );
    expect(providerResponse.ok).toBe(true);
    const providerHistory = (await providerResponse.json()) as {
      data: Array<Record<string, unknown>>;
      meta: { total: number };
    };
    expect(providerHistory.meta.total).toBe(1);
    expect(providerHistory.data[0]).toMatchObject({
      channel: 'EMAIL',
      status: 'SENT',
      attempts: 1,
      idempotencyKey: `notification:${job.id}:EMAIL`,
    });
    expect(JSON.stringify(providerHistory.data[0])).not.toContain(
      'notificaciones-',
    );
  });

  it('procesa una notificación de incidencia por Outbox y evita duplicados', async () => {
    const fixture = await createConfirmedOrder();
    const incidentId = randomUUID();
    incidentIds.push(incidentId);
    const incidentNumber = `INC-NOTIFY-${incidentId.slice(0, 8)}`;
    const correlationId = randomUUID();

    await dataSource.transaction(async (manager) => {
      await new OutboxService().enqueue(manager, {
        jobType: 'notifications.incident-status.v1',
        aggregateType: 'INCIDENT',
        aggregateId: incidentId,
        payloadVersion: 1,
        deduplicationKey: `notification-incident-${incidentId}-REPORTED`,
        correlationId,
        payload: {
          incidentId,
          userId,
          orderId: fixture.orderId,
          incidentNumber,
          type: 'RETURN',
          status: 'REPORTED',
        },
      });
    });

    const job = await findIncidentJob(incidentId);
    await expect(dispatcher.processBatch()).resolves.toBe(1);
    await expect(dispatcher.processBatch()).resolves.toBe(0);

    const [history] = (await dataSource.query(
      `SELECT "status", "attempt_count", "event_type", "order_id"
       FROM "notifications"."notification_history"
       WHERE "order_id" = $1`,
      [fixture.orderId],
    )) as Array<Record<string, unknown>>;
    expect(history).toMatchObject({
      status: 'SENT',
      attempt_count: 1,
      event_type: 'INCIDENT_REPORTED',
      order_id: fixture.orderId,
    });

    const providerResponse = await fetch(
      `${MESSAGING_URL}/messages?channel=EMAIL`,
    );
    expect(providerResponse.ok).toBe(true);
    const providerHistory = (await providerResponse.json()) as {
      data: Array<Record<string, unknown>>;
      meta: { total: number };
    };
    expect(providerHistory.meta.total).toBe(1);
    expect(providerHistory.data[0]).toMatchObject({
      channel: 'EMAIL',
      status: 'SENT',
      attempts: 1,
      idempotencyKey: `notification:${job.id}:EMAIL`,
    });
  });

  it('procesa la incidencia de un envío por Outbox y Messaging sin exponer detalles', async () => {
    const fixture = await createConfirmedOrder();
    const shipmentId = randomUUID();
    shipmentIds.push(shipmentId);
    const correlationId = randomUUID();

    await dataSource.transaction(async (manager) => {
      await new OutboxService().enqueue(manager, {
        jobType: SHIPMENT_INCIDENT_NOTIFICATION_JOB_TYPE,
        aggregateType: 'SHIPMENT',
        aggregateId: shipmentId,
        payloadVersion: 1,
        deduplicationKey: `shipment-incident:${shipmentId}`,
        correlationId,
        payload: {
          shipmentId,
          orderId: fixture.orderId,
          userId,
          orderNumber: fixture.orderNumber,
          status: 'INCIDENT',
        },
      });
    });

    const job = await findShipmentIncidentJob(shipmentId);
    await expect(dispatcher.processBatch()).resolves.toBe(1);
    await expect(dispatcher.processBatch()).resolves.toBe(0);

    const [history] = (await dataSource.query(
      `SELECT "status", "event_type", "order_id", "correlation_id"
       FROM "notifications"."notification_history"
       WHERE "order_id" = $1`,
      [fixture.orderId],
    )) as Array<Record<string, unknown>>;
    expect(history).toMatchObject({
      status: 'SENT',
      event_type: 'SHIPMENT_INCIDENT_REPORTED',
      order_id: fixture.orderId,
      correlation_id: correlationId,
    });

    const providerResponse = await fetch(
      `${MESSAGING_URL}/messages?channel=EMAIL`,
    );
    expect(providerResponse.ok).toBe(true);
    const providerHistory = (await providerResponse.json()) as {
      data: Array<Record<string, unknown>>;
      meta: { total: number };
    };
    expect(providerHistory.meta.total).toBe(1);
    expect(providerHistory.data[0]).toMatchObject({
      channel: 'EMAIL',
      status: 'SENT',
      attempts: 1,
      idempotencyKey: `notification:${job.id}:EMAIL`,
    });
    expect(JSON.stringify(providerHistory.data[0])).not.toContain('reason');
  });

  const assertFailureRecovery = async (
    scenario: 'CHANNEL_DOWN' | 'FAIL_FIRST_N',
  ): Promise<void> => {
    const fixture = await createConfirmedOrder();
    await setScenario({
      channel: 'EMAIL',
      scenario,
      ...(scenario === 'FAIL_FIRST_N' ? { failFirstN: 1 } : {}),
    });
    await orders.transitionOrderStatus(
      fixture.orderId,
      'PREPARING',
      { actorId: userId, correlationId: randomUUID() },
      `Escenario ${scenario} E2E`,
    );

    const job = await findJob(fixture.orderId);
    await expect(dispatcher.processBatch()).resolves.toBe(1);
    const [failed] = (await dataSource.query(
      `SELECT "status", "attempt_count", "last_error_sanitized"
       FROM "integration"."outbox_jobs" WHERE "id" = $1`,
      [job.id],
    )) as Array<Record<string, unknown>>;
    expect(failed).toMatchObject({
      status: 'RETRY_SCHEDULED',
      attempt_count: 1,
      last_error_sanitized: 'PROVIDER_UNAVAILABLE',
    });

    const [pendingHistory] = (await dataSource.query(
      `SELECT "status", "attempt_count", "sanitized_error_code"
       FROM "notifications"."notification_history" WHERE "order_id" = $1`,
      [fixture.orderId],
    )) as Array<Record<string, unknown>>;
    expect(pendingHistory).toMatchObject({
      status: 'PENDING',
      attempt_count: 1,
      sanitized_error_code: 'PROVIDER_UNAVAILABLE',
    });

    const [order] = (await dataSource.query(
      `SELECT "status" FROM "orders"."orders" WHERE "id" = $1`,
      [fixture.orderId],
    )) as Array<{ status: string }>;
    expect(order.status).toBe('PREPARING');

    await setScenario({ channel: 'EMAIL', scenario: 'SUCCESS' });
    await makeRetryReady(job.id);
    await expect(dispatcher.processBatch()).resolves.toBe(1);

    const [recovered] = (await dataSource.query(
      `SELECT "status", "attempt_count" FROM "integration"."outbox_jobs"
       WHERE "id" = $1`,
      [job.id],
    )) as Array<Record<string, unknown>>;
    expect(recovered).toMatchObject({ status: 'SUCCESS', attempt_count: 2 });

    const [sentHistory] = (await dataSource.query(
      `SELECT "status", "attempt_count", "sanitized_error_code"
       FROM "notifications"."notification_history" WHERE "order_id" = $1`,
      [fixture.orderId],
    )) as Array<Record<string, unknown>>;
    expect(sentHistory).toMatchObject({
      status: 'SENT',
      attempt_count: 2,
      sanitized_error_code: null,
    });
  };

  it('mantiene la orden y recupera un canal caído con reintento', async () => {
    await assertFailureRecovery('CHANNEL_DOWN');
  });

  it('recupera un fallo FAIL_FIRST_N sin duplicar el mensaje lógico', async () => {
    await assertFailureRecovery('FAIL_FIRST_N');
  });
});
