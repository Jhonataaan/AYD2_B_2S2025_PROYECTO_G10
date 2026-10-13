import { randomUUID } from 'node:crypto';
import type { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type {
  AuthUserContext,
  OrderDto,
  OrderStatus,
  PaymentStatus,
} from '@sgo/contracts';
import { createDatabaseOptions } from '@sgo/database';
import { OutboxService } from '@sgo/outbox';
import {
  PayklikHttpAdapter,
  PaymentReconciliationService,
  PaymentReconciliationStore,
} from '@sgo/payments';
import type { OrderUseCases } from '../src/orders/application/ports/order-use-cases.port.js';
import { PaymentsService } from '../src/payments/application/payments.service.js';
import { PaymentsRepository } from '../src/payments/infrastructure/persistence/payments.repository.js';

/**
 * Contingencia y conciliación de cobros con PostgreSQL y el simulador PayKlik
 * reales. Solo corre en el servicio `backend-tests` de compose.
 */
const reconciliationDescribe =
  process.env.RUN_OUTBOX_POSTGRES_E2E === 'true' &&
  process.env.RUN_PAYKLIK_CONTRACT_E2E === 'true'
    ? describe
    : describe.skip;

const PAYKLIK_URL = process.env.PAYKLIK_BASE_URL ?? 'http://payklik:3000';
const PAYKLIK_KEY = process.env.PAYKLIK_API_KEY ?? 'payklik-demo-key';

reconciliationDescribe('Conciliación de cobros con PostgreSQL y PayKlik reales', () => {
  let dataSource: DataSource;
  let payments: PaymentsService;
  let reconciliation: PaymentReconciliationService;
  let store: PaymentReconciliationStore;
  const userId = randomUUID();
  const customer: AuthUserContext = {
    id: userId,
    email: `conciliacion-${userId}@example.com`,
    fullName: 'Cliente de conciliación E2E',
    roles: ['CLIENT'],
    channel: 'WEB',
  };
  const financeId = randomUUID();
  let orderId: string;

  beforeAll(async () => {
    if (
      process.env.DB_HOST !== 'postgres-outbox-test' ||
      process.env.DB_NAME !== 'sgo_outbox_test' ||
      process.env.DB_USER !== 'sgo_test'
    ) {
      throw new Error(
        'Se rechazan las pruebas de conciliación sin la base dedicada postgres-outbox-test.',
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
      entities: [],
    });
    await dataSource.initialize();
    await dataSource.runMigrations({ transaction: 'all' });

    await dataSource.query(
      `INSERT INTO "identity"."users" ("id", "email", "password_hash", "full_name", "channel")
       VALUES ($1, $2, 'no-usado', $3, 'WEB'), ($4, $5, 'no-usado', 'Finanzas E2E', 'WEB')`,
      [
        userId,
        customer.email,
        customer.fullName,
        financeId,
        `finanzas-${financeId}@example.com`,
      ],
    );

    const values: Record<string, unknown> = {
      PAYKLIK_BASE_URL: PAYKLIK_URL,
      PAYKLIK_API_KEY: PAYKLIK_KEY,
      PAYKLIK_REQUEST_TIMEOUT_MS: 400,
    };
    const config = {
      get: (key: string, fallback?: unknown) => values[key] ?? fallback,
    } as unknown as ConfigService;
    const provider = new PayklikHttpAdapter(config);
    const outbox = new OutboxService();

    payments = new PaymentsService(
      new PaymentsRepository(dataSource, outbox),
      provider,
      ordersOnDatabase(dataSource),
    );
    store = new PaymentReconciliationStore(dataSource, outbox);
    reconciliation = new PaymentReconciliationService(store, provider, config);
  }, 60_000);

  afterEach(async () => {
    await fetch(`${PAYKLIK_URL}/__admin/reset`, { method: 'POST' });
  });

  afterAll(async () => {
    if (dataSource?.isInitialized) {
      await dataSource.query(
        `DELETE FROM "payments"."payment_reconciliations"
          WHERE "payment_id" IN (SELECT "id" FROM "payments"."payments" WHERE "customer_id" = $1)`,
        [userId],
      );
      await dataSource.query(
        `DELETE FROM "integration"."outbox_jobs"
          WHERE "aggregate_id" IN (
            SELECT "id"::text FROM "payments"."payments" WHERE "customer_id" = $1
            UNION SELECT "id"::text FROM "orders"."orders" WHERE "customer_id" = $1)`,
        [userId],
      );
      await dataSource.query(
        `DELETE FROM "payments"."payments" WHERE "customer_id" = $1`,
        [userId],
      );
      await dataSource.query(
        `DELETE FROM "billing"."invoices" WHERE "customer_id" = $1`,
        [userId],
      );
      await dataSource.query(
        `DELETE FROM "orders"."orders" WHERE "customer_id" = $1`,
        [userId],
      );
      await dataSource.query(
        `DELETE FROM "identity"."users" WHERE "id" IN ($1, $2)`,
        [userId, financeId],
      );
      await dataSource.destroy();
    }
  });

  const newOrder = async () => {
    orderId = randomUUID();
    await dataSource.query(
      `INSERT INTO "orders"."orders"
         ("id", "order_number", "customer_id", "channel", "total_amount", "total_currency", "status")
       VALUES ($1, $2, $3, 'WEB', 250.00, 'GTQ', 'PENDING_PAYMENT')`,
      [orderId, `ORD-REC-${orderId.slice(0, 8)}`, userId],
    );
    return orderId;
  };

  const context = (key?: string) => ({
    correlationId: randomUUID(),
    actorId: userId,
    idempotencyKey: key,
  });
  const pay = (key: string) =>
    payments.createPayment(
      orderId,
      { method: 'CARD', paymentToken: 'tok_e2e_visa' },
      customer,
      context(key),
    );
  const reconcile = (paymentId: string, trigger: 'WORKER' | 'MANUAL' = 'WORKER') =>
    reconciliation.reconcile(paymentId, {
      trigger,
      actorId: trigger === 'MANUAL' ? financeId : null,
      correlationId: randomUUID(),
    });
  const setScenario = async (body: Record<string, unknown>) => {
    const response = await fetch(`${PAYKLIK_URL}/__admin/scenario`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    expect(response.status).toBe(200);
  };
  const providerTotal = async () => {
    const response = await fetch(`${PAYKLIK_URL}/payments`, {
      headers: { authorization: `Bearer ${PAYKLIK_KEY}` },
    });
    return ((await response.json()) as { meta: { total: number } }).meta.total;
  };
  const one = async <T>(sql: string, params: unknown[]): Promise<T[]> =>
    (await dataSource.query(sql, params)) as T[];
  const orderStatus = async () =>
    (
      await one<{ status: OrderStatus }>(
        `SELECT "status" FROM "orders"."orders" WHERE "id" = $1`,
        [orderId],
      )
    )[0].status;
  const paymentStatus = async (id: string) =>
    (
      await one<{ status: PaymentStatus }>(
        `SELECT "status" FROM "payments"."payments" WHERE "id" = $1`,
        [id],
      )
    )[0].status;
  const jobsFor = (aggregateId: string, jobType: string) =>
    one<{ id: string; status: string; payload: Record<string, unknown> }>(
      `SELECT "id", "status", "payload" FROM "integration"."outbox_jobs"
        WHERE "aggregate_id" = $1 AND "job_type" = $2`,
      [aggregateId, jobType],
    );
  const logFor = (paymentId: string) =>
    one<{ trigger: string; outcome: string; previous_status: string; new_status: string }>(
      `SELECT "trigger", "outcome", "previous_status", "new_status"
         FROM "payments"."payment_reconciliations"
        WHERE "payment_id" = $1 ORDER BY "created_at"`,
      [paymentId],
    );

  it('un timeout tras procesar encola el trabajo de contingencia y la conciliación aprueba sin cobrar dos veces', async () => {
    await newOrder();
    await setScenario({ scenario: 'TIMEOUT_AFTER_PROCESSING', delayMs: 1500 });

    const unknown = await pay('rec-key-0001');

    expect(unknown.status).toBe('UNKNOWN');
    const jobs = await jobsFor(unknown.id, 'payments.charge-reconciliation.v1');
    expect(jobs).toHaveLength(1);
    expect(jobs[0].status).toBe('PENDING');
    expect(jobs[0].payload).toEqual({ paymentId: unknown.id, orderId });
    const [notification] = await jobsFor(
      unknown.id,
      'notifications.payment-status.v1',
    );
    expect(notification.payload).toEqual({
      paymentId: unknown.id,
      orderId,
      userId,
      previousStatus: 'PENDING',
      newStatus: 'UNKNOWN',
    });

    const result = await reconcile(unknown.id);

    expect(result).toEqual({
      outcome: 'APPROVED',
      status: 'APPROVED',
      errorCode: null,
    });
    expect(await paymentStatus(unknown.id)).toBe('APPROVED');
    const erpJobs = await jobsFor(orderId, 'erp.customer-payment-registration.v1');
    expect(erpJobs).toHaveLength(1);
    expect(erpJobs[0].payload).toMatchObject({ orderId, customerId: userId });
    // El pago aprobado ya no deja la orden en PAID: pasa directo a
    // PENDING_FISCAL (retenida para emisión/certificación fiscal) y de ahí
    // el worker de facturación la mueve a CONFIRMED. Ver
    // PaymentReconciliationStore.markOrderPaid().
    expect(await orderStatus()).toBe('PENDING_FISCAL');
    expect(await providerTotal()).toBe(1);

    const [attempt] = await one<{ status: string }>(
      `SELECT "status" FROM "payments"."payment_attempts" WHERE "payment_id" = $1`,
      [unknown.id],
    );
    expect(attempt.status).toBe('APPROVED');
    const history = await one<{ new_status: string; actor_role: string }>(
      `SELECT "new_status", "actor_role" FROM "orders"."order_status_history" WHERE "order_id" = $1`,
      [orderId],
    );
    expect(history).toEqual([
      { new_status: 'PENDING_FISCAL', actor_role: 'SYSTEM' },
    ]);
    expect(
      await jobsFor(orderId, 'notifications.order-status.v1'),
    ).toHaveLength(1);
    expect(await logFor(unknown.id)).toEqual([
      {
        trigger: 'WORKER',
        outcome: 'APPROVED',
        previous_status: 'UNKNOWN',
        new_status: 'APPROVED',
      },
    ]);
  });

  it('repetir o ejecutar en paralelo la conciliación no duplica efectos', async () => {
    await newOrder();
    await setScenario({ scenario: 'TIMEOUT_AFTER_PROCESSING', delayMs: 1500 });
    const unknown = await pay('rec-key-0002');

    const results = await Promise.all([
      reconcile(unknown.id),
      reconcile(unknown.id, 'MANUAL'),
    ]);
    const again = await reconcile(unknown.id);

    expect(results.map((r) => r.outcome).sort()).toEqual([
      'ALREADY_RESOLVED',
      'APPROVED',
    ]);
    expect(again.outcome).toBe('ALREADY_RESOLVED');
    expect(await logFor(unknown.id)).toHaveLength(1);
    expect(await jobsFor(orderId, 'erp.customer-payment-registration.v1')).toHaveLength(1);
    expect(
      await jobsFor(orderId, 'notifications.order-status.v1'),
    ).toHaveLength(1);
    expect(await providerTotal()).toBe(1);
  });

  it('si PayKlik nunca procesó el cobro, la conciliación lo reintenta con la misma llave una sola vez', async () => {
    await newOrder();
    await setScenario({ scenario: 'TIMEOUT_BEFORE_PROCESSING', delayMs: 1500 });
    const unknown = await pay('rec-key-0003');
    expect(unknown.status).toBe('UNKNOWN');
    expect(await providerTotal()).toBe(0);

    // La pasarela sigue caída: el cobro permanece en verificación, nunca rechazado.
    const stillDown = await reconcile(unknown.id);
    expect(stillDown).toMatchObject({
      outcome: 'STILL_UNKNOWN',
      status: 'UNKNOWN',
    });
    expect(await paymentStatus(unknown.id)).toBe('UNKNOWN');
    expect(await orderStatus()).toBe('PENDING_PAYMENT');

    await setScenario({ scenario: 'SUCCESS' });
    const recovered = await reconcile(unknown.id);

    expect(recovered.outcome).toBe('APPROVED');
    // Igual que en el otro test: el pago aprobado deja la orden en
    // PENDING_FISCAL, no en PAID (ver PaymentReconciliationStore.markOrderPaid()).
    expect(await orderStatus()).toBe('PENDING_FISCAL');
    expect(await providerTotal()).toBe(1);
    const log = await logFor(unknown.id);
    expect(log.map((entry) => entry.outcome)).toEqual([
      'STILL_UNKNOWN',
      'APPROVED',
    ]);
  });

  it('notifica el rechazo descubierto al conciliar y deja la orden pendiente', async () => {
    await newOrder();
    await setScenario({ scenario: 'FAIL_FIRST_N', failFirstN: 1 });
    const unknown = await pay('rec-key-0004');
    expect(unknown.status).toBe('UNKNOWN');

    await setScenario({ scenario: 'REJECTED' });
    expect((await reconcile(unknown.id)).outcome).toBe('REJECTED');
    const notifications = await jobsFor(
      unknown.id,
      'notifications.payment-status.v1',
    );
    expect(notifications).toHaveLength(2);
    expect(
      notifications.map((job) => job.payload.newStatus).sort(),
    ).toEqual(['REJECTED', 'UNKNOWN']);
    expect(await orderStatus()).toBe('PENDING_PAYMENT');
  });

  it('el barrido encuentra cobros huérfanos sin trabajo y encolarlos es idempotente', async () => {
    await newOrder();
    const paymentId = randomUUID();
    await dataSource.query(
      `INSERT INTO "payments"."payments" (
         "id", "order_id", "customer_id", "channel", "method", "amount_minor",
         "currency", "status", "idempotency_key", "request_fingerprint",
         "payment_token", "created_at", "updated_at")
       VALUES ($1, $2, $3, 'WEB', 'CARD', 25000, 'GTQ', 'PENDING', $4, $5,
               'tok_e2e_visa', now() - interval '10 minutes', now() - interval '10 minutes')`,
      [paymentId, orderId, userId, `rec-orphan-${paymentId}`, 'a'.repeat(64)],
    );
    await dataSource.query(
      `INSERT INTO "payments"."payment_attempts" (
         "id", "payment_id", "kind", "attempt_number", "operation_key",
         "provider_idempotency_key", "amount_minor", "currency", "status", "channel", "correlation_id")
       VALUES ($1, $2, 'CHARGE', 1, $3, $4, 25000, 'GTQ', 'PENDING', 'WEB', 'corr-orphan')`,
      [randomUUID(), paymentId, `rec-orphan-${paymentId}`, `payment:${paymentId}`],
    );

    const pending = await store.findUnresolvedWithoutJob(120, 50);
    expect(pending).toContainEqual({ paymentId, orderId });

    await store.ensureReconciliationJob({ paymentId, orderId }, 'corr-sweep');
    await store.ensureReconciliationJob({ paymentId, orderId }, 'corr-sweep');

    expect(
      await jobsFor(paymentId, 'payments.charge-reconciliation.v1'),
    ).toHaveLength(1);
    const after = await store.findUnresolvedWithoutJob(120, 50);
    expect(after.map((p) => p.paymentId)).not.toContain(paymentId);

    // El cobro huérfano jamás llegó a PayKlik: se concilia reintentando con la llave original.
    const result = await reconcile(paymentId);
    expect(result.outcome).toBe('APPROVED');
    expect(await paymentStatus(paymentId)).toBe('APPROVED');
  });

  it('el panel lista los cobros sin resultado con su trabajo y marca los que requieren atención', async () => {
    await newOrder();
    await setScenario({ scenario: 'HTTP_500' });
    const unknown = await pay('rec-key-0006');
    expect(unknown.status).toBe('UNKNOWN');

    const [job] = await jobsFor(unknown.id, 'payments.charge-reconciliation.v1');
    await dataSource.query(
      `UPDATE "integration"."outbox_jobs" SET "status" = 'DEAD_LETTER' WHERE "id" = $1`,
      [job.id],
    );

    const items = await store.listUnresolved(120, 100);
    const item = items.find((entry) => entry.paymentId === unknown.id);
    expect(item).toMatchObject({
      orderId,
      status: 'UNKNOWN',
      amount: { amountMinor: 25000, currency: 'GTQ' },
      lastErrorCode: 'PROVIDER_UNAVAILABLE',
      needsAttention: true,
      job: { id: job.id, status: 'DEAD_LETTER' },
    });
    expect(JSON.stringify(item)).not.toContain('tok_e2e_visa');

    const summary = await store.summarize(120);
    expect(summary.unknown).toBeGreaterThanOrEqual(1);
    expect(summary.needsAttention).toBeGreaterThanOrEqual(1);
    expect(summary.oldestUnresolvedSeconds).not.toBeNull();

    await setScenario({ scenario: 'SUCCESS' });
    await reconcile(unknown.id, 'MANUAL');
    const history = await store.listHistory(50);
    expect(history.find((entry) => entry.paymentId === unknown.id)).toMatchObject(
      { trigger: 'MANUAL', outcome: 'APPROVED', newStatus: 'APPROVED' },
    );
    const remaining = await store.listUnresolved(120, 100);
    expect(remaining.map((entry) => entry.paymentId)).not.toContain(unknown.id);
  });

  it('la bitácora de conciliación no almacena alias de tarjeta ni llaves del proveedor', async () => {
    const rows = await one<{ row: string }>(
      `SELECT to_jsonb(r)::text AS "row" FROM "payments"."payment_reconciliations" r
        WHERE "payment_id" IN (SELECT "id" FROM "payments"."payments" WHERE "customer_id" = $1)`,
      [userId],
    );

    expect(rows.length).toBeGreaterThan(0);
    for (const { row } of rows) {
      expect(row).not.toContain('tok_e2e_visa');
      expect(row).not.toContain('payment:');
    }
  });
});

/** Órdenes reales de la base, sin las reglas de negocio de OrdersService (cubiertas en sus pruebas). */
function ordersOnDatabase(dataSource: DataSource): OrderUseCases {
  const load = async (id: string): Promise<OrderDto> => {
    const rows = (await dataSource.query(
      `SELECT * FROM "orders"."orders" WHERE "id" = $1`,
      [id],
    )) as Array<Record<string, any>>;
    const row = rows[0];
    return {
      id: row.id,
      orderNumber: row.order_number,
      customerId: row.customer_id,
      channel: row.channel,
      total: {
        amountMinor: Math.round(Number(row.total_amount) * 100),
        currency: row.total_currency,
      },
      status: row.status,
      items: [],
      history: [],
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
    };
  };

  return {
    getOrderById: (id: string) => load(id),
    transitionOrderStatus: async (id: string, status: OrderStatus) => {
      await dataSource.query(
        `UPDATE "orders"."orders" SET "status" = $1, "updated_at" = now() WHERE "id" = $2`,
        [status, id],
      );
      return load(id);
    },
  } as unknown as OrderUseCases;
}
