import { ConflictException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  CREDIT_APPLICATION_DECIDED_EVENT_V1,
  INVOICE_GENERATION_JOB_TYPE,
  type ErpCreditHistoryPort,
  type ErpCustomerCreditHistoryResponse,
} from '@sgo/contracts';
import {
  CREDIT_EVALUATION_JOB_TYPE,
  CREDIT_POLICY_V1_DEFAULTS,
  CreditApplicationService,
  CreditDecisionService,
  CreditEligibilityService,
  CreditStore,
  ErpCreditHistoryReader,
} from '@sgo/credit';
import { createDatabaseOptions } from '@sgo/database';
import { OutboxService, type EnqueueOutboxJob } from '@sgo/outbox';

/**
 * Crédito propio contra PostgreSQL real: idempotencia concurrente, decisión
 * atómica (solicitud, obligación, pedido, factura y evento) y rollback sin
 * eventos huérfanos. Solo corre en el servicio `backend-tests` de compose.
 */
const creditDescribe =
  process.env.RUN_OUTBOX_POSTGRES_E2E === 'true' ? describe : describe.skip;

const NOW = new Date('2026-10-11T12:00:00.000Z');

function erpHistory(
  customerId: string,
  overrides: Partial<ErpCustomerCreditHistoryResponse> = {},
): ErpCustomerCreditHistoryResponse {
  return {
    customerId,
    hasHistory: true,
    observedAt: '2026-10-10T12:00:00.000Z',
    period: {
      from: '2026-04-11T00:00:00.000Z',
      to: '2026-10-11T00:00:00.000Z',
    },
    purchases: {
      orderCount: 4,
      totalAmount: { amountMinor: 120_000, currency: 'GTQ' },
    },
    payments: { dueCount: 4, paidOnTimeCount: 4, paidLateCount: 0, unpaidCount: 0 },
    returns: {
      returnCount: 0,
      returnedAmount: { amountMinor: 0, currency: 'GTQ' },
    },
    ...overrides,
  };
}

creditDescribe('Crédito propio con PostgreSQL real', () => {
  let dataSource: DataSource;
  let outbox: OutboxService;
  let store: CreditStore;
  let applications: CreditApplicationService;
  let decisions: CreditDecisionService;

  // Comportamiento del ERP simulado, ajustable por prueba.
  let erpBehavior: (customerId: string) => Promise<ErpCustomerCreditHistoryResponse | null>;

  const userId = randomUUID();
  const otherUserId = randomUUID();
  const orderIds: string[] = [];

  const erp: ErpCreditHistoryPort = {
    fetchCreditHistory: (customerId) => erpBehavior(customerId),
  };

  function buildServices(outboxService: OutboxService) {
    const clock = () => NOW;
    const creditStore = new CreditStore(dataSource, outboxService);
    const reader = new ErpCreditHistoryReader(
      erp,
      { countIncidentsSince: async () => 0 },
      clock,
    );
    const eligibility = new CreditEligibilityService(
      reader,
      CREDIT_POLICY_V1_DEFAULTS,
      clock,
    );
    return {
      creditStore,
      applications: new CreditApplicationService(creditStore),
      decisions: new CreditDecisionService(creditStore, eligibility, clock),
    };
  }

  beforeAll(async () => {
    if (
      process.env.DB_HOST !== 'postgres-outbox-test' ||
      process.env.DB_NAME !== 'sgo_outbox_test' ||
      process.env.DB_USER !== 'sgo_test'
    ) {
      throw new Error(
        'Se rechazan las pruebas de crédito sin la base dedicada postgres-outbox-test.',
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
       VALUES ($1, $2, 'no-usado', 'Cliente crédito E2E', 'WEB'),
              ($3, $4, 'no-usado', 'Otro cliente E2E', 'WEB')`,
      [
        userId,
        `credito-${userId}@example.com`,
        otherUserId,
        `credito-${otherUserId}@example.com`,
      ],
    );

    outbox = new OutboxService();
    ({ creditStore: store, applications, decisions } = buildServices(outbox));
  }, 60_000);

  beforeEach(() => {
    erpBehavior = async (customerId) => erpHistory(customerId);
  });

  afterAll(async () => {
    if (!dataSource?.isInitialized) return;
    const invoiceRows: Array<{ id: string }> = await dataSource.query(
      `SELECT "id"::text AS "id" FROM "billing"."invoices" WHERE "order_id" = ANY($1::uuid[])`,
      [orderIds],
    );
    const applicationRows: Array<{ id: string }> = await dataSource.query(
      `SELECT "id"::text AS "id" FROM "credit"."credit_applications" WHERE "order_id" = ANY($1::uuid[])`,
      [orderIds],
    );
    const aggregateIds = [
      ...invoiceRows.map((r) => r.id),
      ...applicationRows.map((r) => r.id),
    ];
    await dataSource.query(
      `DELETE FROM "integration"."outbox_jobs" WHERE "aggregate_id" = ANY($1::text[])`,
      [aggregateIds],
    );
    await dataSource.query(
      `DELETE FROM "credit"."credit_obligations" WHERE "order_id" = ANY($1::uuid[])`,
      [orderIds],
    );
    await dataSource.query(
      `DELETE FROM "credit"."credit_applications" WHERE "order_id" = ANY($1::uuid[])`,
      [orderIds],
    );
    await dataSource.query(
      `DELETE FROM "billing"."invoices" WHERE "order_id" = ANY($1::uuid[])`,
      [orderIds],
    );
    await dataSource.query(
      `DELETE FROM "orders"."orders" WHERE "id" = ANY($1::uuid[])`,
      [orderIds],
    );
    await dataSource.query(
      `DELETE FROM "identity"."users" WHERE "id" = ANY($1::uuid[])`,
      [[userId, otherUserId]],
    );
    await dataSource.destroy();
  });

  const newOrder = async (ownerId = userId, status = 'CREDIT_PENDING') => {
    const id = randomUUID();
    orderIds.push(id);
    await dataSource.query(
      `INSERT INTO "orders"."orders"
         ("id", "order_number", "customer_id", "channel", "total_amount", "total_currency", "status")
       VALUES ($1, $2, $3, 'WEB', 2500.00, 'GTQ', $4)`,
      [id, `ORD-CRD-${id.slice(0, 8)}`, ownerId, status],
    );
    return id;
  };

  const command = (orderId: string, key = `key-${randomUUID()}`, amountMinor = 250_000) => ({
    orderId,
    customerId: userId,
    amount: { amountMinor, currency: 'GTQ' },
    context: { correlationId: randomUUID(), idempotencyKey: key },
  });

  const one = async <T>(sql: string, params: unknown[]): Promise<T[]> =>
    (await dataSource.query(sql, params)) as T[];

  const jobsFor = (aggregateId: string, jobType: string) =>
    one<{ id: string; status: string }>(
      `SELECT "id", "status" FROM "integration"."outbox_jobs"
        WHERE "aggregate_id" = $1 AND "job_type" = $2`,
      [aggregateId, jobType],
    );

  const orderStatus = async (orderId: string) =>
    (
      await one<{ status: string }>(
        `SELECT "status" FROM "orders"."orders" WHERE "id" = $1`,
        [orderId],
      )
    )[0].status;

  const evaluate = (applicationId: string, isFinalAttempt = false) =>
    decisions.evaluate(applicationId, {
      context: { correlationId: randomUUID() },
      isFinalAttempt,
    });

  it('crea la solicitud pendiente y encola su evaluación en la misma transacción', async () => {
    const orderId = await newOrder();

    const created = await applications.createApplication(command(orderId));

    expect(created).toMatchObject({
      orderId,
      status: 'PENDING_EVALUATION',
      repaymentPeriodDays: 30,
      requestedAmount: { amountMinor: 250_000, currency: 'GTQ' },
    });
    expect(
      await jobsFor(created.applicationId, CREDIT_EVALUATION_JOB_TYPE),
    ).toHaveLength(1);
  });

  it('cinco envíos simultáneos con la misma llave crean una sola solicitud y un solo trabajo', async () => {
    const orderId = await newOrder();
    const key = `key-${randomUUID()}`;

    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        applications.createApplication(command(orderId, key)),
      ),
    );

    expect(new Set(results.map((r) => r.applicationId)).size).toBe(1);
    const rows = await one<{ total: string }>(
      `SELECT count(*) AS "total" FROM "credit"."credit_applications" WHERE "order_id" = $1`,
      [orderId],
    );
    expect(Number(rows[0].total)).toBe(1);
    expect(
      await jobsFor(results[0].applicationId, CREDIT_EVALUATION_JOB_TYPE),
    ).toHaveLength(1);
  });

  it('la misma llave con otro monto se rechaza y no modifica la solicitud original', async () => {
    const orderId = await newOrder();
    const key = `key-${randomUUID()}`;
    const original = await applications.createApplication(
      command(orderId, key),
    );

    await expect(
      applications.createApplication(command(orderId, key, 999_999)),
    ).rejects.toBeInstanceOf(ConflictException);

    const stored = await applications.getApplicationById(
      original.applicationId,
      userId,
    );
    expect(stored?.requestedAmount.amountMinor).toBe(250_000);
  });

  it('otro cliente no ve la solicitud: responde igual que si no existiera', async () => {
    const orderId = await newOrder();
    const created = await applications.createApplication(command(orderId));

    await expect(
      applications.getApplicationById(created.applicationId, otherUserId),
    ).resolves.toBeNull();
    await expect(
      applications.getApplicationByOrderId(orderId, otherUserId),
    ).resolves.toBeNull();
  });

  it('aprobar es atómico: solicitud, obligación, pedido, factura y evento; repetir no duplica', async () => {
    const orderId = await newOrder();
    const created = await applications.createApplication(command(orderId));

    const first = await evaluate(created.applicationId);
    const second = await evaluate(created.applicationId);

    expect(first).toEqual({ outcome: 'APPROVED' });
    expect(second).toEqual({ outcome: 'ALREADY_DECIDED' });

    const [application] = await one<{
      status: string;
      policy_version: string;
      due_at: Date;
      decided_at: Date;
    }>(
      `SELECT "status", "policy_version", "due_at", "decided_at"
         FROM "credit"."credit_applications" WHERE "id" = $1`,
      [created.applicationId],
    );
    expect(application.status).toBe('APPROVED');
    expect(application.policy_version).toBe('v1.1.0');
    expect(application.due_at.toISOString()).toBe('2026-11-10T12:00:00.000Z');

    const obligations = await one(
      `SELECT 1 FROM "credit"."credit_obligations" WHERE "application_id" = $1`,
      [created.applicationId],
    );
    expect(obligations).toHaveLength(1);

    expect(await orderStatus(orderId)).toBe('PENDING_FISCAL');
    const invoices = await one<{ id: string; status: string }>(
      `SELECT "id", "status" FROM "billing"."invoices" WHERE "order_id" = $1`,
      [orderId],
    );
    expect(invoices).toEqual([expect.objectContaining({ status: 'PENDING' })]);
    expect(
      await jobsFor(invoices[0].id, INVOICE_GENERATION_JOB_TYPE),
    ).toHaveLength(1);

    const events = await jobsFor(
      created.applicationId,
      CREDIT_APPLICATION_DECIDED_EVENT_V1,
    );
    expect(events).toHaveLength(1);
    const history = await one(
      `SELECT 1 FROM "orders"."order_status_history"
        WHERE "order_id" = $1 AND "new_status" = 'PENDING_FISCAL'`,
      [orderId],
    );
    expect(history).toHaveLength(1);
  });

  it('rechazar devuelve el pedido a PENDING_PAYMENT, sin obligación ni factura', async () => {
    const orderId = await newOrder();
    erpBehavior = async (customerId) =>
      erpHistory(customerId, {
        payments: { dueCount: 4, paidOnTimeCount: 2, paidLateCount: 0, unpaidCount: 2 },
      });
    const created = await applications.createApplication(command(orderId));

    const result = await evaluate(created.applicationId);

    expect(result).toEqual({ outcome: 'REJECTED' });
    const stored = await applications.getApplicationById(
      created.applicationId,
      userId,
    );
    expect(stored).toMatchObject({
      status: 'REJECTED',
      publicReasonCodes: ['POLICY_CRITERIA_NOT_MET'],
    });
    expect(stored?.dueAt).toBeUndefined();
    expect(await orderStatus(orderId)).toBe('PENDING_PAYMENT');
    expect(
      await one(
        `SELECT 1 FROM "credit"."credit_obligations" WHERE "application_id" = $1`,
        [created.applicationId],
      ),
    ).toHaveLength(0);
    expect(
      await one(`SELECT 1 FROM "billing"."invoices" WHERE "order_id" = $1`, [
        orderId,
      ]),
    ).toHaveLength(0);
  });

  it('un ERP caído no rechaza: pide reintento, y en el último intento cierra con su razón', async () => {
    const orderId = await newOrder();
    erpBehavior = async () => {
      throw new Error('ERP_TIMEOUT');
    };
    const created = await applications.createApplication(command(orderId));

    const retry = await evaluate(created.applicationId);
    expect(retry).toEqual({ outcome: 'RETRY' });
    expect(
      (await applications.getApplicationById(created.applicationId, userId))
        ?.status,
    ).toBe('PENDING_EVALUATION');
    expect(await orderStatus(orderId)).toBe('CREDIT_PENDING');

    const final = await evaluate(created.applicationId, true);
    expect(final).toEqual({ outcome: 'REJECTED' });
    const stored = await applications.getApplicationById(
      created.applicationId,
      userId,
    );
    expect(stored?.publicReasonCodes).toEqual(['HISTORY_UNAVAILABLE']);
    expect(await orderStatus(orderId)).toBe('PENDING_PAYMENT');
  });

  it('si falla el evento, la decisión completa se revierte y no queda nada huérfano', async () => {
    const orderId = await newOrder();
    const created = await applications.createApplication(command(orderId));

    const failingOutbox = {
      enqueue: async (manager: never, job: EnqueueOutboxJob) => {
        if (job.jobType === CREDIT_APPLICATION_DECIDED_EVENT_V1) {
          throw new Error('falla simulada del Outbox');
        }
        return outbox.enqueue(manager, job);
      },
    } as unknown as OutboxService;
    const failing = buildServices(failingOutbox);

    await expect(
      failing.decisions.evaluate(created.applicationId, {
        context: { correlationId: randomUUID() },
        isFinalAttempt: false,
      }),
    ).rejects.toThrow('falla simulada');

    expect(
      (await applications.getApplicationById(created.applicationId, userId))
        ?.status,
    ).toBe('PENDING_EVALUATION');
    expect(await orderStatus(orderId)).toBe('CREDIT_PENDING');
    expect(
      await one(
        `SELECT 1 FROM "credit"."credit_obligations" WHERE "application_id" = $1`,
        [created.applicationId],
      ),
    ).toHaveLength(0);
    expect(
      await one(`SELECT 1 FROM "billing"."invoices" WHERE "order_id" = $1`, [
        orderId,
      ]),
    ).toHaveLength(0);
    expect(
      await jobsFor(created.applicationId, CREDIT_APPLICATION_DECIDED_EVENT_V1),
    ).toHaveLength(0);
  });

  it('una decisión terminal no se puede modificar ni siquiera con SQL directo', async () => {
    const orderId = await newOrder();
    const created = await applications.createApplication(command(orderId));
    await evaluate(created.applicationId);

    await expect(
      dataSource.query(
        `UPDATE "credit"."credit_applications" SET "policy_version" = 'otra'
          WHERE "id" = $1`,
        [created.applicationId],
      ),
    ).rejects.toThrow(/terminal state/);
  });

  it('no existen dos obligaciones para la misma solicitud', async () => {
    const orderId = await newOrder();
    const created = await applications.createApplication(command(orderId));
    await evaluate(created.applicationId);

    await expect(
      dataSource.query(
        `INSERT INTO "credit"."credit_obligations"
           ("application_id", "order_id", "customer_id", "amount_minor", "currency", "due_at")
         VALUES ($1, $2, $3, 1, 'GTQ', now())`,
        [created.applicationId, orderId, userId],
      ),
    ).rejects.toThrow(/uq_credit_obligations/);
  });

  it('recupera un pedido CREDIT_PENDING que quedó sin solicitud, una sola vez', async () => {
    const orderId = await newOrder();
    await dataSource.query(
      `UPDATE "orders"."orders" SET "updated_at" = now() - interval '10 minutes' WHERE "id" = $1`,
      [orderId],
    );

    const orphans = await store.findOrdersAwaitingApplication(120, 100);
    const orphan = orphans.find((o) => o.orderId === orderId);
    expect(orphan).toEqual({
      orderId,
      customerId: userId,
      amountMinor: 250_000,
      currency: 'GTQ',
    });

    const recovery = {
      orderId: orphan!.orderId,
      customerId: orphan!.customerId,
      amount: { amountMinor: orphan!.amountMinor, currency: orphan!.currency },
      context: {
        correlationId: randomUUID(),
        idempotencyKey: `credit-recovery:${orderId}`,
      },
    };
    const first = await applications.createApplication(recovery);
    const second = await applications.createApplication(recovery);

    expect(second.applicationId).toBe(first.applicationId);
    const stillOrphan = (
      await store.findOrdersAwaitingApplication(120, 100)
    ).some((o) => o.orderId === orderId);
    expect(stillOrphan).toBe(false);
  });

  it('la solicitud recuperada y la del checkout comparten recurso aunque la llave sea otra', async () => {
    const orderId = await newOrder();
    const recovered = await applications.createApplication(
      command(orderId, `credit-recovery:${orderId}`),
    );

    const fromCheckout = await applications.createApplication(
      command(orderId, `checkout-key-${randomUUID()}`),
    );

    expect(fromCheckout.applicationId).toBe(recovered.applicationId);
  });
});
