import { randomUUID } from 'node:crypto';
import { ConfigModule } from '@nestjs/config';
import { Test, type TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { DatabaseModule } from '@sgo/database';
import { CREDIT_APPLICATION_DECIDED_EVENT_V1 } from '@sgo/contracts';
import {
  CREDIT_EVALUATION_JOB_TYPE,
  CreditApplicationService,
} from '@sgo/credit';
import { OutboxHandlerRegistry, OutboxWorkerStore } from '@sgo/outbox';
import { CreditWorkerModule } from '../../../../worker/src/credit/credit-worker.module.js';
import { CreditRecoverySweeper } from '../../../../worker/src/credit/credit-recovery.sweeper.js';
import { OutboxWorkerService } from '../../../../worker/src/outbox/outbox-worker.service.js';
import { OutboxJobDispatcher } from '../../../../worker/src/outbox/outbox-job-dispatcher.service.js';
import {
  OUTBOX_WORKER_OPTIONS,
  type OutboxWorkerOptions,
} from '../../../../worker/src/outbox/outbox-worker.options.js';
import {
  bootstrapSecurityApp,
  teardownSecurityApp,
  type SecurityTestUser,
} from '../../security/support/security-app.js';

export const MESSAGING_URL = process.env.MESSAGING_BASE_URL ?? '';
export const ERP_URL = process.env.ERP_BASE_URL ?? '';

/** Solo la política de espera de la prueba se acelera; no cambia la configuración del proyecto. */
export const TEST_WORKER_OPTIONS: OutboxWorkerOptions = {
  pollIntervalMs: 1_000,
  shutdownTimeoutMs: 5_000,
  batchSize: 10,
  leaseDurationMs: 2_000,
  maxAttempts: 3,
  retryBaseDelayMs: 1,
  retryMaxDelayMs: 10,
};

export interface CreditNotificationFixture {
  user: SecurityTestUser;
  orderId: string;
  applicationId: string;
}

export interface CreditJobRow {
  id: string;
  status: string;
  attemptCount: number;
}

export async function createCreditNotificationContext(apiPort = 0) {
  // Nunca se resetean simuladores locales de uso humano ni endpoints remotos.
  if (
    process.env.DATABASE_URL ||
    !/^http:\/\/credit-test-messaging(?:-[a-f0-9]{8})?:3000$/.test(
      new URL(MESSAGING_URL).origin,
    ) ||
    !/^http:\/\/credit-test-erp(?:-[a-f0-9]{8})?:3000$/.test(
      new URL(ERP_URL).origin,
    )
  ) {
    throw new Error(
      'La suite exige los simuladores descartables credit-test-messaging y credit-test-erp.',
    );
  }
  const api = await bootstrapSecurityApp();
  await api.app.listen(apiPort, apiPort ? '0.0.0.0' : '127.0.0.1');
  const orderIds: string[] = [];
  let worker: TestingModule;
  let dispatcher: OutboxJobDispatcher;

  async function startWorker() {
    worker = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        DatabaseModule,
        CreditWorkerModule,
      ],
    })
      // Controlar el scheduler no sustituye productores, handlers ni persistencia.
      .overrideProvider(OutboxWorkerService)
      .useValue({})
      .overrideProvider(CreditRecoverySweeper)
      .useValue({})
      .overrideProvider(OUTBOX_WORKER_OPTIONS)
      .useValue(TEST_WORKER_OPTIONS)
      .compile();
    await worker.init();
    const productionRegistry = worker.get(OutboxHandlerRegistry);
    const scopedRegistry = new OutboxHandlerRegistry();
    for (const type of [
      CREDIT_EVALUATION_JOB_TYPE,
      CREDIT_APPLICATION_DECIDED_EVENT_V1,
    ]) {
      const handler = productionRegistry.get(type);
      if (!handler)
        throw new Error(`El módulo productivo no registró ${type}.`);
      scopedRegistry.register(handler);
    }
    // El mismo dispatcher productivo, acotado a los tipos de este incremento.
    dispatcher = new OutboxJobDispatcher(
      new OutboxWorkerStore(worker.get(DataSource)),
      scopedRegistry,
      TEST_WORKER_OPTIONS,
    );
  }
  await startWorker();

  async function resetProviders() {
    for (const url of [MESSAGING_URL, ERP_URL]) {
      const response = await fetch(`${url}/__admin/reset`, { method: 'POST' });
      if (!response.ok)
        throw new Error('No se pudo preparar el simulador descartable.');
    }
  }

  async function createFixture(
    withHistory = true,
  ): Promise<CreditNotificationFixture> {
    const user = await api.createUser('CLIENT');
    if (withHistory) {
      // Registrar compras anteriores por el contrato HTTP real, sin alterar la política.
      for (let index = 0; index < 2; index++) {
        const previousOrderId = randomUUID();
        const response = await fetch(
          `${ERP_URL}/customers/${user.id}/record-sale`,
          {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'idempotency-key': `erp-sale:${previousOrderId}:${user.id}`,
            },
            body: JSON.stringify({
              orderId: previousOrderId,
              amountMinor: 100_000,
              currency: 'GTQ',
              occurredAt: new Date().toISOString(),
            }),
          },
        );
        if (!response.ok)
          throw new Error(
            `No se pudo registrar el historial ERP: ${response.status}.`,
          );
      }
    }
    const orderId = randomUUID();
    orderIds.push(orderId);
    await api.dataSource.query(
      `INSERT INTO "orders"."orders"
      ("id", "order_number", "customer_id", "channel", "total_amount", "total_currency", "status")
      VALUES ($1, $2, $3, 'WEB', 2500.00, 'GTQ', 'CREDIT_PENDING')`,
      [orderId, `ORD-CN-${orderId.slice(0, 8)}`, user.id],
    );
    // Se usa el caso de negocio existente; nunca se fabrica el evento de decisión.
    const application = await api.app
      .get(CreditApplicationService)
      .createApplication({
        orderId,
        customerId: user.id,
        amount: { amountMinor: 250_000, currency: 'GTQ' },
        context: { correlationId: randomUUID(), idempotencyKey: randomUUID() },
      });
    return { user, orderId, applicationId: application.applicationId };
  }

  async function jobFor(
    applicationId: string,
    type:
      | typeof CREDIT_APPLICATION_DECIDED_EVENT_V1
      | typeof CREDIT_EVALUATION_JOB_TYPE = CREDIT_APPLICATION_DECIDED_EVENT_V1,
  ): Promise<CreditJobRow> {
    const rows: CreditJobRow[] = await api.dataSource.query(
      `SELECT "id", "status", "attempt_count" AS "attemptCount"
      FROM "integration"."outbox_jobs" WHERE "aggregate_id" = $1 AND "job_type" = $2`,
      [applicationId, type],
    );
    if (rows.length !== 1)
      throw new Error(
        `Se esperaba un trabajo ${type}, encontrados: ${rows.length}.`,
      );
    return rows[0];
  }

  async function makeReady(jobId: string) {
    await api.dataSource.query(
      `UPDATE "integration"."outbox_jobs" SET "next_attempt_at" = clock_timestamp() WHERE "id" = $1`,
      [jobId],
    );
  }

  async function setScenario(
    scenario: 'SUCCESS' | 'CHANNEL_DOWN' | 'FAIL_FIRST_N',
  ) {
    const response = await fetch(`${MESSAGING_URL}/__admin/scenario`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        channel: 'EMAIL',
        scenario,
        ...(scenario === 'FAIL_FIRST_N' ? { failFirstN: 1 } : {}),
      }),
    });
    if (!response.ok)
      throw new Error('No se pudo configurar el escenario de prueba.');
  }

  async function historyFor(orderId: string) {
    return await api.dataSource.query<
      Array<{
        id: string;
        status: string;
        eventType: string;
        attemptCount: number;
      }>
    >(
      `SELECT "id", "status", "event_type" AS "eventType", "attempt_count" AS "attemptCount"
      FROM "notifications"."notification_history" WHERE "order_id" = $1`,
      [orderId],
    );
  }

  async function providerMessages() {
    const response = await fetch(`${MESSAGING_URL}/messages?channel=EMAIL`);
    if (!response.ok) throw new Error('No se pudo consultar el simulador.');
    return (await response.json()) as {
      data: Array<{ idempotencyKey: string; status: string; attempts: number }>;
      meta: { total: number };
    };
  }

  async function close() {
    await worker?.close();
    if (orderIds.length) {
      const aggregates: Array<{ id: string }> = await api.dataSource.query(
        `
        SELECT "id"::text FROM "credit"."credit_applications" WHERE "order_id" = ANY($1::uuid[])
        UNION ALL SELECT "id"::text FROM "billing"."invoices" WHERE "order_id" = ANY($1::uuid[])`,
        [orderIds],
      );
      await api.dataSource.query(
        `DELETE FROM "notifications"."notification_history" WHERE "order_id" = ANY($1::uuid[])`,
        [orderIds],
      );
      await api.dataSource.query(
        `DELETE FROM "integration"."outbox_jobs" WHERE "aggregate_id" = ANY($1::text[])`,
        [aggregates.map((row) => row.id)],
      );
      await api.dataSource.query(
        `DELETE FROM "credit"."credit_obligations" WHERE "order_id" = ANY($1::uuid[])`,
        [orderIds],
      );
      await api.dataSource.query(
        `DELETE FROM "credit"."credit_applications" WHERE "order_id" = ANY($1::uuid[])`,
        [orderIds],
      );
      await api.dataSource.query(
        `DELETE FROM "billing"."invoices" WHERE "order_id" = ANY($1::uuid[])`,
        [orderIds],
      );
      await api.dataSource.query(
        `DELETE FROM "orders"."orders" WHERE "id" = ANY($1::uuid[])`,
        [orderIds],
      );
    }
    await teardownSecurityApp(api);
  }

  return {
    api,
    createFixture,
    resetProviders,
    jobFor,
    makeReady,
    setScenario,
    historyFor,
    providerMessages,
    close,
    get worker() {
      return worker;
    },
    get dispatcher() {
      return dispatcher;
    },
    async restartWorker() {
      await worker.close();
      await startWorker();
    },
  };
}

export type CreditNotificationContext = Awaited<
  ReturnType<typeof createCreditNotificationContext>
>;
