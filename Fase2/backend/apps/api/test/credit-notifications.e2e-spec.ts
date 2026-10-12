import { randomUUID } from 'node:crypto';
import request from 'supertest';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { DataSource } from 'typeorm';
import { CREDIT_APPLICATION_DECIDED_EVENT_V1 } from '@sgo/contracts';
import { CREDIT_EVALUATION_JOB_TYPE, CreditStore } from '@sgo/credit';
import { NotificationDeliveryStore } from '@sgo/notifications';
import { OutboxService, OutboxWorkerStore } from '@sgo/outbox';
import { CreditDecisionNotificationHandler } from '../../worker/src/notifications/credit-decision-notification.handler.js';
import { observeNotificationStream } from './notifications/support/notification-stream.observer.js';
import {
  createCreditNotificationContext,
  TEST_WORKER_OPTIONS,
  type CreditNotificationContext,
  type CreditNotificationFixture,
} from './notifications/support/credit-notification.context.js';

const integrationDescribe =
  process.env.RUN_OUTBOX_POSTGRES_E2E === 'true' &&
  process.env.RUN_MESSAGING_INTEGRATION_E2E === 'true'
    ? describe
    : describe.skip;

/** Productores, registro de handlers, PostgreSQL, ERP, Messaging y SSE reales. */
integrationDescribe(
  'Decisión de crédito → Outbox → worker → Messaging → historial/SSE',
  () => {
    let context: CreditNotificationContext;
    beforeAll(async () => {
      context = await createCreditNotificationContext();
    }, 90_000);
    beforeEach(async () => {
      await context.resetProviders();
    });
    afterAll(async () => {
      if (context) await context.close();
    });

    async function evaluate(fixture: CreditNotificationFixture) {
      expect(await context.dispatcher.processBatch()).toBe(1);
      expect(
        await context.jobFor(fixture.applicationId, CREDIT_EVALUATION_JOB_TYPE),
      ).toMatchObject({ status: 'SUCCESS' });
      return context.jobFor(fixture.applicationId);
    }

    async function assertApprovedOrderUnchanged(
      fixture: CreditNotificationFixture,
    ) {
      const application = await context.api.app
        .get(CreditStore)
        .findById(fixture.applicationId);
      expect(application?.status).toBe('APPROVED');
      const [order] = await context.api.dataSource.query(
        `SELECT "status" FROM "orders"."orders" WHERE "id" = $1`,
        [fixture.orderId],
      );
      expect(order.status).toBe('PENDING_FISCAL');
      const [obligations] = await context.api.dataSource.query(
        `SELECT count(*)::int AS total FROM "credit"."credit_obligations" WHERE "application_id" = $1`,
        [fixture.applicationId],
      );
      expect(obligations.total).toBe(1);
    }

    it.each([
      [true, 'APPROVED', 'CREDIT_APPROVED', 'PENDING_FISCAL'],
      [false, 'REJECTED', 'CREDIT_REJECTED', 'PENDING_PAYMENT'],
    ] as const)(
      'notifica una decisión %s obtenida desde el ERP real',
      async (withHistory, decision, eventType, orderStatus) => {
        const fixture = await context.createFixture(withHistory);
        const stream = await observeNotificationStream(
          context.api.app,
          fixture.user.token,
        );
        try {
          const job = await evaluate(fixture);
          expect(job.status).toBe('PENDING');
          expect(await context.dispatcher.processBatch()).toBe(1);
          expect(await context.jobFor(fixture.applicationId)).toMatchObject({
            status: 'SUCCESS',
            attemptCount: 1,
          });
          expect(await context.historyFor(fixture.orderId)).toEqual([
            expect.objectContaining({
              status: 'SENT',
              eventType,
              attemptCount: 1,
            }),
          ]);
          expect(
            (
              await context.api.app
                .get(CreditStore)
                .findById(fixture.applicationId)
            )?.status,
          ).toBe(decision);
          const [order] = await context.api.dataSource.query(
            `SELECT "status" FROM "orders"."orders" WHERE "id" = $1`,
            [fixture.orderId],
          );
          expect(order.status).toBe(orderStatus);
          await vi.waitFor(() =>
            expect(
              stream.events.some((frame) =>
                frame.includes('notifications.changed'),
              ),
            ).toBe(true),
          );
          expect(stream.events.join()).not.toContain(fixture.user.email);

          const history = await request(context.api.app.getHttpServer())
            .get('/account/notifications')
            .query({ orderId: fixture.orderId })
            .set('Authorization', `Bearer ${fixture.user.token}`);
          expect(history.status).toBe(200);
          expect(history.body.total).toBe(1);
          expect(history.body.items[0]).toMatchObject({
            eventType,
            status: 'SENT',
          });
          expect(history.body.items[0]).not.toHaveProperty('payload');
          expect(history.body.items[0]).not.toHaveProperty('publicReasonCodes');
          const other = await context.api.createUser('CLIENT');
          const otherHistory = await request(context.api.app.getHttpServer())
            .get('/account/notifications')
            .query({ orderId: fixture.orderId })
            .set('Authorization', `Bearer ${other.token}`);
          expect(otherHistory.body.total).toBe(0);

          const messages = await context.providerMessages();
          expect(messages.meta.total).toBe(1);
          expect(messages.data[0]).toMatchObject({
            status: 'SENT',
            idempotencyKey: `notification:${job.id}:EMAIL`,
            attempts: 1,
          });
          expect(JSON.stringify(messages.data)).not.toContain(
            fixture.user.email,
          );
        } finally {
          await stream.close();
        }
      },
    );

    it.each(['FAIL_FIRST_N', 'CHANNEL_DOWN'] as const)(
      'recupera %s sin revertir la decisión y conservando un mensaje lógico',
      async (scenario) => {
        const fixture = await context.createFixture();
        const job = await evaluate(fixture);
        await context.setScenario(scenario);
        expect(await context.dispatcher.processBatch()).toBe(1);
        expect(await context.jobFor(fixture.applicationId)).toMatchObject({
          status: 'RETRY_SCHEDULED',
          attemptCount: 1,
        });
        expect(await context.historyFor(fixture.orderId)).toEqual([
          expect.objectContaining({ status: 'PENDING', attemptCount: 1 }),
        ]);
        await assertApprovedOrderUnchanged(fixture);
        // Recrear el contenedor DI demuestra que no depende de estado en memoria del worker.
        await context.restartWorker();
        if (scenario === 'CHANNEL_DOWN') await context.setScenario('SUCCESS');
        await context.makeReady(job.id);
        expect(await context.dispatcher.processBatch()).toBe(1);
        expect(await context.jobFor(fixture.applicationId)).toMatchObject({
          status: 'SUCCESS',
          attemptCount: 2,
        });
        expect(await context.historyFor(fixture.orderId)).toEqual([
          expect.objectContaining({ status: 'SENT', attemptCount: 2 }),
        ]);
        const messages = await context.providerMessages();
        expect(messages.meta.total).toBe(1);
        expect(messages.data[0].attempts).toBe(2);
        await assertApprovedOrderUnchanged(fixture);
      },
    );

    it('agota intentos, conserva crédito/pedido y reprocesa por el endpoint ADMIN sin duplicados', async () => {
      const fixture = await context.createFixture();
      const job = await evaluate(fixture);
      await context.setScenario('CHANNEL_DOWN');
      for (
        let attempt = 0;
        attempt < TEST_WORKER_OPTIONS.maxAttempts;
        attempt++
      ) {
        await context.makeReady(job.id);
        expect(await context.dispatcher.processBatch()).toBe(1);
      }
      expect(await context.jobFor(fixture.applicationId)).toMatchObject({
        status: 'DEAD_LETTER',
        attemptCount: 3,
      });
      expect(await context.historyFor(fixture.orderId)).toEqual([
        expect.objectContaining({ status: 'FAILED', attemptCount: 3 }),
      ]);
      await assertApprovedOrderUnchanged(fixture);
      const admin = await context.api.createUser('ADMIN');
      const key = randomUUID();
      const reprocess = () =>
        request(context.api.app.getHttpServer())
          .post(`/admin/outbox/jobs/${job.id}/reprocess`)
          .set('Authorization', `Bearer ${admin.token}`)
          .set('Idempotency-Key', key);
      const first = await reprocess();
      const duplicate = await reprocess();
      expect(first.status).toBe(201);
      expect(duplicate.body.requestId).toBe(first.body.requestId);
      await context.setScenario('SUCCESS');
      expect(await context.dispatcher.processBatch()).toBe(1);
      expect(await context.jobFor(fixture.applicationId)).toMatchObject({
        status: 'SUCCESS',
        attemptCount: 4,
      });
      expect(await context.historyFor(fixture.orderId)).toHaveLength(1);
      expect((await context.historyFor(fixture.orderId))[0].status).toBe(
        'SENT',
      );
      expect((await context.providerMessages()).meta.total).toBe(1);
    });

    it('recupera una entrega confirmada sin ACK de Outbox después de vencer el lease', async () => {
      const fixture = await context.createFixture();
      const job = await evaluate(fixture);
      const store = new OutboxWorkerStore(context.worker.get(DataSource));
      const [claimed] = await store.claimBatch({
        batchSize: 1,
        maxAttempts: 3,
        leaseDurationMs: 2_000,
        jobTypes: [CREDIT_APPLICATION_DECIDED_EVENT_V1],
      });
      expect(claimed.id).toBe(job.id);
      await context.worker
        .get(CreditDecisionNotificationHandler)
        .handle(claimed, { signal: new AbortController().signal });
      // Simular muerte antes de markSucceeded: solo se adelanta el lease en la base descartable.
      await context.api.dataSource.query(
        `UPDATE "integration"."outbox_jobs" SET "lease_expires_at" = clock_timestamp() - interval '1 second' WHERE "id" = $1`,
        [job.id],
      );
      await context.restartWorker();
      expect(await context.dispatcher.processBatch()).toBe(1);
      expect(await context.jobFor(fixture.applicationId)).toMatchObject({
        status: 'SUCCESS',
        attemptCount: 2,
      });
      expect(await context.historyFor(fixture.orderId)).toEqual([
        expect.objectContaining({ status: 'SENT', attemptCount: 1 }),
      ]);
      const messages = await context.providerMessages();
      expect(messages.meta.total).toBe(1);
      expect(messages.data[0].attempts).toBe(1);
    });

    it('deduplica si Messaging aceptó el envío pero falla el ACK del historial', async () => {
      const fixture = await context.createFixture();
      const job = await evaluate(fixture);
      const markSent = vi
        .spyOn(context.worker.get(NotificationDeliveryStore), 'markSent')
        .mockRejectedValueOnce(
          new Error('Interrupción controlada antes de confirmar el historial.'),
        );
      try {
        expect(await context.dispatcher.processBatch()).toBe(1);
      } finally {
        markSent.mockRestore();
      }
      expect(await context.jobFor(fixture.applicationId)).toMatchObject({
        status: 'RETRY_SCHEDULED',
      });
      expect((await context.providerMessages()).data[0].status).toBe('SENT');
      expect((await context.historyFor(fixture.orderId))[0].status).toBe(
        'PENDING',
      );
      await context.restartWorker();
      await context.makeReady(job.id);
      expect(await context.dispatcher.processBatch()).toBe(1);
      expect((await context.jobFor(fixture.applicationId)).status).toBe(
        'SUCCESS',
      );
      expect((await context.historyFor(fixture.orderId))[0].status).toBe(
        'SENT',
      );
      const messages = await context.providerMessages();
      expect(messages.meta.total).toBe(1);
      expect(messages.data[0].attempts).toBe(1);
    });

    it('rollback de la transición no deja decisiones, obligaciones, avisos ni facturas huérfanos', async () => {
      const fixture = await context.createFixture();
      const outbox = context.worker.get(OutboxService);
      const enqueue = outbox.enqueue.bind(outbox);
      const failure = vi
        .spyOn(outbox, 'enqueue')
        .mockImplementation(async (manager, input) => {
          if (input.jobType === CREDIT_APPLICATION_DECIDED_EVENT_V1)
            throw new Error('Fallo controlado antes del commit.');
          return enqueue(manager, input);
        });
      try {
        expect(await context.dispatcher.processBatch()).toBe(1);
      } finally {
        failure.mockRestore();
      }
      expect(
        (await context.api.app.get(CreditStore).findById(fixture.applicationId))
          ?.status,
      ).toBe('PENDING_EVALUATION');
      const [state] = await context.api.dataSource.query(
        `SELECT o."status",
      (SELECT count(*)::int FROM "credit"."credit_obligations" WHERE "order_id" = o."id") AS obligations,
      (SELECT count(*)::int FROM "billing"."invoices" WHERE "order_id" = o."id") AS invoices,
      (SELECT count(*)::int FROM "integration"."outbox_jobs" WHERE "aggregate_id" = $2 AND "job_type" = $3) AS events
      FROM "orders"."orders" o WHERE o."id" = $1`,
        [
          fixture.orderId,
          fixture.applicationId,
          CREDIT_APPLICATION_DECIDED_EVENT_V1,
        ],
      );
      expect(state).toMatchObject({
        status: 'CREDIT_PENDING',
        obligations: 0,
        invoices: 0,
        events: 0,
      });
      expect(await context.historyFor(fixture.orderId)).toEqual([]);
      expect((await context.providerMessages()).meta.total).toBe(0);
      const evaluation = await context.jobFor(
        fixture.applicationId,
        CREDIT_EVALUATION_JOB_TYPE,
      );
      await context.makeReady(evaluation.id);
      expect(await context.dispatcher.processBatch()).toBe(1);
      expect(await context.dispatcher.processBatch()).toBe(1);
      expect((await context.historyFor(fixture.orderId))[0].status).toBe(
        'SENT',
      );
    });
  },
);
