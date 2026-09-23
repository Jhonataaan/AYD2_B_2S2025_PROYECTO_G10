import { randomUUID } from 'node:crypto';
import type { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { CartUseCases } from '../src/cart/application/ports/cart-use-cases.port.js';
import { OrdersService } from '../src/orders/application/orders.service.js';
import { OutboxJobDispatcher } from '../../worker/src/outbox/outbox-job-dispatcher.service.js';
import type { OutboxWorkerOptions } from '../../worker/src/outbox/outbox-worker.options.js';
import {
  OrderStatusNotificationHandler,
} from '../../worker/src/notifications/order-status-notification.handler.js';
import { MessagingHttpAdapter } from '../../worker/src/notifications/messaging-http.adapter.js';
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

const MESSAGING_URL =
  process.env.MESSAGING_BASE_URL ?? 'http://messaging:3000';

const workerOptions: OutboxWorkerOptions = {
  pollIntervalMs: 1_000,
  shutdownTimeoutMs: 30_000,
  batchSize: 10,
  leaseDurationMs: 60_000,
  maxAttempts: 3,
  retryBaseDelayMs: 1,
  retryMaxDelayMs: 10,
};

integrationDescribe('Notificaciones de orden de extremo a extremo', () => {
  let dataSource: DataSource;
  let dispatcher: OutboxJobDispatcher;
  let orders: OrdersService;
  const userId = randomUUID();
  const customerId = randomUUID();
  const orderId = randomUUID();
  const orderNumber = `ORD-NOTIFY-${orderId.slice(0, 8)}`;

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
    // Aísla este escenario de trabajos de notificación que dejen otras suites.
    await dataSource.query(
      `DELETE FROM "integration"."outbox_jobs"
       WHERE "job_type" = 'notifications.order-status.v1'`,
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
    const handler = new OrderStatusNotificationHandler(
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
    const registry = new OutboxHandlerRegistry();
    registry.register(handler);
    dispatcher = new OutboxJobDispatcher(
      new OutboxWorkerStore(dataSource),
      registry,
      workerOptions,
    );
  }, 60_000);

  afterEach(async () => {
    await fetch(`${MESSAGING_URL}/__admin/reset`, { method: 'POST' });
  });

  afterAll(async () => {
    if (!dataSource?.isInitialized) return;

    await dataSource.query(
      `DELETE FROM "notifications"."notification_history" WHERE "order_id" = $1`,
      [orderId],
    );
    await dataSource.query(
      `DELETE FROM "integration"."outbox_jobs" WHERE "aggregate_id" = $1`,
      [orderId],
    );
    await dataSource.query(
      `DELETE FROM "orders"."orders" WHERE "id" = $1`,
      [orderId],
    );
    await dataSource.query(
      `DELETE FROM "identity"."customers" WHERE "id" = $1`,
      [customerId],
    );
    await dataSource.query(
      `DELETE FROM "identity"."users" WHERE "id" = $1`,
      [userId],
    );
    await dataSource.destroy();
  });

  it('publica, procesa y deduplica una notificación de cambio de estado', async () => {
    const correlationId = randomUUID();
    await orders.transitionOrderStatus(
      orderId,
      'PREPARING',
      { actorId: userId, correlationId },
      'Avance de preparación E2E',
    );

    const jobs = (await dataSource.query(
      `SELECT "id", "status" FROM "integration"."outbox_jobs"
       WHERE "aggregate_id" = $1 AND "job_type" = 'notifications.order-status.v1'`,
      [orderId],
    )) as Array<{ id: string; status: string }>;
    expect(jobs).toHaveLength(1);
    expect(jobs[0].status).toBe('PENDING');

    await expect(dispatcher.processBatch()).resolves.toBe(1);
    await expect(dispatcher.processBatch()).resolves.toBe(0);

    const [job] = (await dataSource.query(
      `SELECT "status", "attempt_count" FROM "integration"."outbox_jobs"
       WHERE "id" = $1`,
      [jobs[0].id],
    )) as Array<{ status: string; attempt_count: number }>;
    expect(job).toMatchObject({ status: 'SUCCESS', attempt_count: 1 });

    const history = (await dataSource.query(
      `SELECT "status", "attempt_count", "channel", "correlation_id"
       FROM "notifications"."notification_history"
       WHERE "order_id" = $1`,
      [orderId],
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
      idempotencyKey: `notification:${jobs[0].id}:EMAIL`,
    });
    expect(JSON.stringify(providerHistory.data[0])).not.toContain(
      'notificaciones-',
    );
  });
});
