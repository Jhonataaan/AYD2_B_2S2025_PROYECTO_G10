import { randomUUID } from 'node:crypto';
import { ConflictException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type {
  AuthUserContext,
  OrderDto,
  OrderStatus,
  PaymentDto,
} from '@sgo/contracts';
import { createDatabaseOptions } from '@sgo/database';
import { OutboxService } from '@sgo/outbox';
import { PayklikHttpAdapter } from '@sgo/payments';
import type { OrderUseCases } from '../src/orders/application/ports/order-use-cases.port.js';
import { PaymentsService } from '../src/payments/application/payments.service.js';
import { PaymentsRepository } from '../src/payments/infrastructure/persistence/payments.repository.js';

/**
 * Integración de pagos con PostgreSQL y el simulador PayKlik reales: repositorio SQL,
 * índices únicos, adaptador HTTP y servicio. Solo corre en el servicio `backend-tests`
 * de compose, que ya levanta la base descartable y el contenedor `payklik`.
 */
const paymentsDescribe =
  process.env.RUN_OUTBOX_POSTGRES_E2E === 'true' &&
  process.env.RUN_PAYKLIK_CONTRACT_E2E === 'true'
    ? describe
    : describe.skip;

const PAYKLIK_URL = process.env.PAYKLIK_BASE_URL ?? 'http://payklik:3000';
const PAYKLIK_KEY = process.env.PAYKLIK_API_KEY ?? 'payklik-demo-key';

paymentsDescribe('Pagos con PostgreSQL y PayKlik reales', () => {
  let dataSource: DataSource;
  let service: PaymentsService;
  const userId = randomUUID();
  const customer: AuthUserContext = {
    id: userId,
    email: `pagos-${userId}@example.com`,
    fullName: 'Cliente de pagos E2E',
    roles: ['CLIENT'],
    channel: 'WEB',
  };
  const finance: AuthUserContext = {
    ...customer,
    id: randomUUID(),
    roles: ['FINANCE'],
  };
  let orderId: string;

  beforeAll(async () => {
    if (
      process.env.DB_HOST !== 'postgres-outbox-test' ||
      process.env.DB_NAME !== 'sgo_outbox_test' ||
      process.env.DB_USER !== 'sgo_test'
    ) {
      throw new Error(
        'Se rechazan las pruebas de pagos sin la base dedicada postgres-outbox-test.',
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
       VALUES ($1, $2, 'no-usado', $3, 'WEB')`,
      [userId, customer.email, customer.fullName],
    );

    const values: Record<string, unknown> = {
      PAYKLIK_BASE_URL: PAYKLIK_URL,
      PAYKLIK_API_KEY: PAYKLIK_KEY,
      PAYKLIK_REQUEST_TIMEOUT_MS: 400,
    };
    const config = {
      get: (key: string, fallback?: unknown) => values[key] ?? fallback,
    };
    service = new PaymentsService(
      new PaymentsRepository(dataSource, new OutboxService()),
      new PayklikHttpAdapter(config as unknown as ConfigService),
      ordersOnDatabase(dataSource),
    );
  }, 60_000);

  afterEach(async () => {
    await fetch(`${PAYKLIK_URL}/__admin/reset`, { method: 'POST' });
  });

  afterAll(async () => {
    if (dataSource?.isInitialized) {
      await dataSource.query(
        `DELETE FROM "integration"."outbox_jobs"
          WHERE "aggregate_id" IN (
            SELECT "id"::text FROM "orders"."orders" WHERE "customer_id" = $1
          )`,
        [userId],
      );
      await dataSource.query(
        `DELETE FROM "payments"."payments" WHERE "customer_id" = $1`,
        [userId],
      );
      await dataSource.query(
        `DELETE FROM "orders"."orders" WHERE "customer_id" = $1`,
        [userId],
      );
      await dataSource.query(`DELETE FROM "identity"."users" WHERE "id" = $1`, [
        userId,
      ]);
      await dataSource.destroy();
    }
  });

  const newOrder = async (status: OrderStatus = 'PENDING_PAYMENT') => {
    orderId = randomUUID();
    await dataSource.query(
      `INSERT INTO "orders"."orders"
         ("id", "order_number", "customer_id", "channel", "total_amount", "total_currency", "status")
       VALUES ($1, $2, $3, 'WEB', 250.00, 'GTQ', $4)`,
      [orderId, `ORD-E2E-${orderId.slice(0, 8)}`, userId, status],
    );
    return orderId;
  };

  const card = { method: 'CARD', paymentToken: 'tok_e2e_visa' } as const;
  const context = (key?: string) => ({
    correlationId: randomUUID(),
    actorId: userId,
    idempotencyKey: key,
  });
  const pay = (key: string, id = orderId) =>
    service.createPayment(id, card, customer, context(key));
  const orderStatus = async () =>
    (
      (await dataSource.query(
        `SELECT "status" FROM "orders"."orders" WHERE "id" = $1`,
        [orderId],
      )) as Array<{ status: OrderStatus }>
    )[0].status;
  const provider = async (path: string) => {
    const response = await fetch(`${PAYKLIK_URL}${path}`, {
      headers: { authorization: `Bearer ${PAYKLIK_KEY}` },
    });
    return { status: response.status, body: (await response.json()) as any };
  };
  const setScenario = async (body: Record<string, unknown>) => {
    const response = await fetch(`${PAYKLIK_URL}/__admin/scenario`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    expect(response.status).toBe(200);
  };

  it('aprueba el cobro con el monto de la orden, la marca pagada y registra el intento', async () => {
    await newOrder();

    const payment = await pay('e2e-key-0001');

    expect(payment).toMatchObject({
      status: 'APPROVED',
      amount: { amountMinor: 25000, currency: 'GTQ' },
    });
    expect(await orderStatus()).toBe('PAID');
    const erpJobs = (await dataSource.query(
      `SELECT "payload" FROM "integration"."outbox_jobs"
        WHERE "aggregate_id" = $1 AND "job_type" = 'erp.customer-payment-registration.v1'`,
      [orderId],
    )) as Array<{ payload: Record<string, unknown> }>;
    expect(erpJobs).toHaveLength(1);
    expect(erpJobs[0].payload).toMatchObject({ orderId, customerId: userId });
    const operations = await provider('/payments');
    expect(operations.body.meta.total).toBe(1);
    expect(operations.body.data[0]).toMatchObject({
      amountMinor: 25000,
      status: 'APPROVED',
      orderId,
    });

    const detail = await service.getPayment(payment.id, finance);
    expect(detail.attempts).toHaveLength(1);
    expect(detail.attempts?.[0]).toMatchObject({
      kind: 'CHARGE',
      status: 'APPROVED',
    });
  });

  it('repetir la llave o enviar dos veces a la vez no cobra dos veces', async () => {
    await newOrder();

    const [first, second] = await Promise.all([
      pay('e2e-key-0002'),
      pay('e2e-key-0002'),
    ]);
    const replay = await pay('e2e-key-0002');

    expect(second.id).toBe(first.id);
    expect(replay.id).toBe(first.id);
    expect((await provider('/payments')).body.meta.total).toBe(1);
    const erpJobs = (await dataSource.query(
      `SELECT "id" FROM "integration"."outbox_jobs"
        WHERE "aggregate_id" = $1 AND "job_type" = 'erp.customer-payment-registration.v1'`,
      [orderId],
    )) as Array<{ id: string }>;
    expect(erpJobs).toHaveLength(1);
  });

  it('con llaves distintas solo un cobro queda vigente por orden', async () => {
    await newOrder();

    const results = await Promise.allSettled([
      pay('e2e-key-0003'),
      pay('e2e-key-0004'),
    ]);

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find(
      (r) => r.status === 'rejected',
    ) as PromiseRejectedResult;
    expect(rejected.reason).toBeInstanceOf(ConflictException);
    expect((await provider('/payments')).body.meta.total).toBe(1);
    const active = (await dataSource.query(
      `SELECT COUNT(*)::int AS "total" FROM "payments"."payments"
        WHERE "order_id" = $1 AND "status" IN ('PENDING','UNKNOWN','APPROVED','REFUND_PENDING')`,
      [orderId],
    )) as Array<{ total: number }>;
    expect(active[0].total).toBe(1);
  });

  it('un rechazo no cambia la orden y permite un nuevo intento con otra llave', async () => {
    await newOrder();
    await setScenario({ scenario: 'REJECTED' });

    const rejected = await pay('e2e-key-0005');
    expect(rejected).toMatchObject({
      status: 'REJECTED',
      failureCode: 'CARD_DECLINED',
    });
    expect(await orderStatus()).toBe('PENDING_PAYMENT');

    await setScenario({ scenario: 'SUCCESS' });
    const approved = await pay('e2e-key-0006');
    expect(approved.status).toBe('APPROVED');
    expect(approved.id).not.toBe(rejected.id);
    expect(await orderStatus()).toBe('PAID');
  });

  it('TIMEOUT_AFTER_PROCESSING deja el cobro en verificación y el pago consultable en PayKlik', async () => {
    await newOrder();
    await setScenario({ scenario: 'TIMEOUT_AFTER_PROCESSING', delayMs: 1500 });

    const unknown = await pay('e2e-key-0007');

    expect(unknown.status).toBe('UNKNOWN');
    expect(await orderStatus()).toBe('PENDING_PAYMENT');
    const stored = await provider(
      `/payments/by-idempotency-key/payment:${unknown.id}`,
    );
    expect(stored.status).toBe(200);
    expect(stored.body.status).toBe('APPROVED');
    await expect(pay('e2e-key-0008')).rejects.toThrow(/verificación/);
    expect((await provider('/payments')).body.meta.total).toBe(1);
  });

  it('HTTP 500 del proveedor deja el cobro en verificación, nunca rechazado', async () => {
    await newOrder();
    await setScenario({ scenario: 'HTTP_500' });

    const payment = await pay('e2e-key-0009');

    expect(payment.status).toBe('UNKNOWN');
    const [attempt] = (await dataSource.query(
      `SELECT "status", "error_code" FROM "payments"."payment_attempts" WHERE "payment_id" = $1`,
      [payment.id],
    )) as Array<{ status: string; error_code: string }>;
    expect(attempt).toEqual({
      status: 'UNKNOWN',
      error_code: 'PROVIDER_UNAVAILABLE',
    });
  });

  it('reembolsa por completo una sola vez aunque se repita la llave', async () => {
    await newOrder();
    const payment = await pay('e2e-key-0010');

    const refunded = await service.refundPayment(
      payment.id,
      {},
      finance,
      context('e2e-refund-0001'),
    );
    const replay = await service.refundPayment(
      payment.id,
      {},
      finance,
      context('e2e-refund-0001'),
    );

    expect(refunded).toMatchObject({
      status: 'REFUNDED',
      refundedAmount: { amountMinor: 25000, currency: 'GTQ' },
    });
    expect(replay.status).toBe('REFUNDED');
    expect(await orderStatus()).toBe('REFUNDED');
    const providerPayment = await provider('/payments');
    expect(providerPayment.body.data[0].refunds).toHaveLength(1);
    expect(providerPayment.body.data[0].status).toBe('REFUNDED');
  });

  it('no almacena PAN ni CVV en ninguna columna de pagos', async () => {
    await newOrder();
    await pay('e2e-key-0011');

    const rows = (await dataSource.query(
      `SELECT (to_jsonb(p) - 'request_fingerprint')::text AS "row" FROM "payments"."payments" p WHERE "order_id" = $1
       UNION ALL
       SELECT to_jsonb(a)::text FROM "payments"."payment_attempts" a
        WHERE "payment_id" IN (SELECT "id" FROM "payments"."payments" WHERE "order_id" = $1)`,
      [orderId],
    )) as Array<{ row: string }>;

    expect(rows.length).toBeGreaterThanOrEqual(2);
    for (const { row } of rows) {
      expect(row).not.toMatch(/(?<![\w-])\d{13,19}(?![\w-])/);
      expect(row.toLowerCase()).not.toContain('cvv');
    }
    const dto: PaymentDto[] = await service.listOrderPayments(
      orderId,
      customer,
      context(),
    );
    expect(JSON.stringify(dto)).not.toContain('tok_e2e_visa');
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
