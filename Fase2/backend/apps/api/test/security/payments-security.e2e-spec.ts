import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { PaymentReconciliationService } from '@sgo/payments';
import {
  authHeader,
  bootstrapSecurityApp,
  teardownSecurityApp,
  type SecurityTestContext,
  type SecurityTestUser,
} from './support/security-app.js';

/**
 * SGO2-22 — /orders/:orderId/payment: acceso cruzado entre clientes, payload
 * adulterado, doble clic/replay con Idempotency-Key y resiliencia ante
 * PayKlik caído. Amenazas cubiertas: doble cobro y suplantación.
 */
const securityDescribe =
  process.env.RUN_OUTBOX_POSTGRES_E2E === 'true' &&
  process.env.RUN_PAYKLIK_CONTRACT_E2E === 'true'
    ? describe
    : describe.skip;

const PAYKLIK_URL = process.env.PAYKLIK_BASE_URL ?? 'http://payklik:3000';
const PAYKLIK_KEY = process.env.PAYKLIK_API_KEY ?? 'payklik-demo-key';

securityDescribe('Seguridad y resiliencia de pagos', () => {
  let ctx: SecurityTestContext;
  let clientA: SecurityTestUser;
  let clientB: SecurityTestUser;
  const createdOrderIds: string[] = [];

  beforeAll(async () => {
    ctx = await bootstrapSecurityApp();
    clientA = await ctx.createUser('CLIENT');
    clientB = await ctx.createUser('CLIENT');
  }, 60_000);

  afterEach(async () => {
    await fetch(`${PAYKLIK_URL}/__admin/reset`, { method: 'POST' });
  });

  afterAll(async () => {
    if (createdOrderIds.length > 0) {
      await ctx.dataSource.query(
        `DELETE FROM "payments"."payment_reconciliations"
          WHERE "payment_id" IN (
            SELECT "id" FROM "payments"."payments" WHERE "order_id" = ANY($1::uuid[]))`,
        [createdOrderIds],
      );
      await ctx.dataSource.query(
        `DELETE FROM "payments"."payment_attempts"
          WHERE "payment_id" IN (
            SELECT "id" FROM "payments"."payments" WHERE "order_id" = ANY($1::uuid[]))`,
        [createdOrderIds],
      );
      await ctx.dataSource.query(
        `DELETE FROM "payments"."payments" WHERE "order_id" = ANY($1::uuid[])`,
        [createdOrderIds],
      );
      // La conciliación aprobada crea facturas (billing.invoices) con FK
      // RESTRICT hacia la orden y el cliente; se borran antes que las órdenes.
      await ctx.dataSource.query(
        `DELETE FROM "billing"."invoices" WHERE "order_id" = ANY($1::uuid[])`,
        [createdOrderIds],
      );
      await ctx.dataSource.query(
        `DELETE FROM "orders"."orders" WHERE "id" = ANY($1::uuid[])`,
        [createdOrderIds],
      );
    }
    await teardownSecurityApp(ctx);
  });

  async function seedOrder(owner: SecurityTestUser): Promise<string> {
    const orderId = randomUUID();
    await ctx.dataSource.query(
      `INSERT INTO "orders"."orders"
         ("id", "order_number", "customer_id", "channel", "total_amount", "total_currency", "status")
       VALUES ($1, $2, $3, 'WEB', 100.00, 'GTQ', 'PENDING_PAYMENT')`,
      [orderId, `ORD-SEC-${orderId.slice(0, 8)}`, owner.id],
    );
    createdOrderIds.push(orderId);
    return orderId;
  }

  it('el cliente A no puede consultar la orden del cliente B', async () => {
    const orderId = await seedOrder(clientB);

    const response = await request(ctx.app.getHttpServer())
      .get(`/orders/${orderId}`)
      .set(...authHeader(clientA));

    expect([403, 404]).toContain(response.status);
  });

  it('el cliente A no puede pagar ni consultar los pagos de la orden del cliente B', async () => {
    const orderId = await seedOrder(clientB);

    const pay = await request(ctx.app.getHttpServer())
      .post(`/orders/${orderId}/payments`)
      .set(...authHeader(clientA))
      .set('Idempotency-Key', randomUUID())
      .send({ method: 'CARD', paymentToken: 'tok_demo_visa' });
    const list = await request(ctx.app.getHttpServer())
      .get(`/orders/${orderId}/payments`)
      .set(...authHeader(clientA));

    expect([403, 404]).toContain(pay.status);
    expect([403, 404]).toContain(list.status);
    const providerPayments = await providerPaymentCount();
    expect(providerPayments).toBe(0);
  });

  it('un payload adulterado con monto o datos de tarjeta se rechaza sin llamar a la pasarela', async () => {
    const orderId = await seedOrder(clientA);

    const response = await request(ctx.app.getHttpServer())
      .post(`/orders/${orderId}/payments`)
      .set(...authHeader(clientA))
      .set('Idempotency-Key', randomUUID())
      .send({
        method: 'CARD',
        paymentToken: 'tok_demo_visa',
        amountMinor: 1,
        cardNumber: '4111111111111111',
        cvv: '123',
      });

    expect(response.status).toBe(400);
    expect(await providerPaymentCount()).toBe(0);
  });

  it('doble clic con la misma Idempotency-Key nunca cobra dos veces', async () => {
    const orderId = await seedOrder(clientA);
    const idempotencyKey = randomUUID();
    const pay = () =>
      request(ctx.app.getHttpServer())
        .post(`/orders/${orderId}/payments`)
        .set(...authHeader(clientA))
        .set('Idempotency-Key', idempotencyKey)
        .send({ method: 'CARD', paymentToken: 'tok_demo_visa' });

    const [first, second] = await Promise.all([pay(), pay()]);

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.body.id).toBe(first.body.id);
    expect(await providerPaymentCount()).toBe(1);
  });

  it('replay con la misma llave pero un payload distinto se rechaza (posible robo de llave)', async () => {
    const orderId = await seedOrder(clientA);
    const idempotencyKey = randomUUID();
    const first = await request(ctx.app.getHttpServer())
      .post(`/orders/${orderId}/payments`)
      .set(...authHeader(clientA))
      .set('Idempotency-Key', idempotencyKey)
      .send({ method: 'CARD', paymentToken: 'tok_demo_visa' });
    expect(first.status).toBe(201);

    const replayWithDifferentToken = await request(ctx.app.getHttpServer())
      .post(`/orders/${orderId}/payments`)
      .set(...authHeader(clientA))
      .set('Idempotency-Key', idempotencyKey)
      .send({ method: 'CARD', paymentToken: 'tok_demo_mastercard' });

    expect(replayWithDifferentToken.status).toBe(409);
    expect(await providerPaymentCount()).toBe(1);
  });

  it('no existe un endpoint público de callback del proveedor: no hay superficie de suplantación', async () => {
    const guesses = [
      '/payments/callback',
      '/payments/webhook',
      '/payklik/callback',
      '/webhooks/payklik',
    ];

    for (const path of guesses) {
      const response = await request(ctx.app.getHttpServer())
        .post(path)
        .send({ status: 'APPROVED', paymentId: randomUUID() });
      expect(response.status).toBe(404);
    }
  });

  it('PayKlik caído deja el cobro en verificación, y un reintento tras el reinicio del worker no cobra dos veces', async () => {
    const orderId = await seedOrder(clientA);
    await setScenario({ scenario: 'TIMEOUT_AFTER_PROCESSING', delayMs: 1500 });

    const charged = await request(ctx.app.getHttpServer())
      .post(`/orders/${orderId}/payments`)
      .set(...authHeader(clientA))
      .set('Idempotency-Key', randomUUID())
      .send({ method: 'CARD', paymentToken: 'tok_demo_visa' });

    expect(charged.status).toBe(201);
    expect(charged.body.status).toBe('UNKNOWN');

    // Simula el reinicio del worker: una primera conciliación se aborta a medio
    // camino (como si el proceso hubiera caído) y una segunda, ya "reiniciada",
    // debe resolver el mismo cobro sin generar un segundo intento en PayKlik.
    const reconciliation = ctx.app.get(PaymentReconciliationService);
    const aborted = new AbortController();
    aborted.abort();
    await reconciliation
      .reconcile(charged.body.id, {
        trigger: 'WORKER',
        correlationId: randomUUID(),
        signal: aborted.signal,
      })
      .catch(() => undefined);

    const result = await reconciliation.reconcile(charged.body.id, {
      trigger: 'WORKER',
      correlationId: randomUUID(),
    });

    expect(result.outcome).toBe('APPROVED');
    expect(await providerPaymentCount()).toBe(1);
  });

  async function providerPaymentCount(): Promise<number> {
    const response = await fetch(`${PAYKLIK_URL}/payments`, {
      headers: { authorization: `Bearer ${PAYKLIK_KEY}` },
    });
    const body = (await response.json()) as { meta: { total: number } };
    return body.meta.total;
  }

  async function setScenario(body: Record<string, unknown>): Promise<void> {
    const response = await fetch(`${PAYKLIK_URL}/__admin/scenario`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    expect(response.status).toBe(200);
  }
});
