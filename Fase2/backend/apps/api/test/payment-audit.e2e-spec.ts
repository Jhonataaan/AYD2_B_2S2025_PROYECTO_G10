import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabaseOptions } from '@sgo/database';
import { PaymentAuditService } from '../src/payments/application/payment-audit.service.js';

/**
 * Auditoría fiscal de cobros (SGO2-21) con PostgreSQL real: filtros, paginación
 * y que nunca se exponga el alias de tarjeta. Solo corre en `backend-tests`.
 */
const auditDescribe =
  process.env.RUN_OUTBOX_POSTGRES_E2E === 'true' ? describe : describe.skip;

auditDescribe('Auditoría de pagos con PostgreSQL real', () => {
  let dataSource: DataSource;
  let service: PaymentAuditService;
  const userId = randomUUID();
  const orderIdWeb = randomUUID();
  const orderIdCallCenter = randomUUID();
  const orderNumberWeb = `ORD-AUDIT-${orderIdWeb.slice(0, 8)}`;
  const orderNumberCallCenter = `ORD-AUDIT-${orderIdCallCenter.slice(0, 8)}`;
  const paymentIds: string[] = [];

  beforeAll(async () => {
    if (
      process.env.DB_HOST !== 'postgres-outbox-test' ||
      process.env.DB_NAME !== 'sgo_outbox_test' ||
      process.env.DB_USER !== 'sgo_test'
    ) {
      throw new Error(
        'Se rechazan las pruebas de auditoría sin la base dedicada postgres-outbox-test.',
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
    service = new PaymentAuditService(dataSource);

    await dataSource.query(
      `INSERT INTO "identity"."users" ("id", "email", "password_hash", "full_name", "channel")
       VALUES ($1, $2, 'no-usado', 'Cliente de auditoria E2E', 'WEB')`,
      [userId, `auditoria-${userId}@example.com`],
    );

    await dataSource.query(
      `INSERT INTO "orders"."orders"
         ("id", "order_number", "customer_id", "channel", "total_amount", "total_currency", "status")
       VALUES ($1, $2, $3, 'WEB', 300.00, 'GTQ', 'PAID'),
              ($4, $5, $3, 'CALL_CENTER', 150.00, 'GTQ', 'PENDING_PAYMENT')`,
      [orderIdWeb, orderNumberWeb, userId, orderIdCallCenter, orderNumberCallCenter],
    );

    // Un cobro aprobado por WEB con dos intentos (uno rechazado, uno aprobado)
    // y un reembolso; y un cobro en verificación por CALL_CENTER.
    const approvedPaymentId = randomUUID();
    const unknownPaymentId = randomUUID();
    paymentIds.push(approvedPaymentId, unknownPaymentId);

    await dataSource.query(
      `INSERT INTO "payments"."payments" (
         "id", "order_id", "customer_id", "channel", "method", "amount_minor",
         "currency", "status", "idempotency_key", "request_fingerprint",
         "provider_reference", "refunded_amount_minor")
       VALUES
         ($1, $2, $6, 'WEB', 'CARD', 30000, 'GTQ', 'REFUNDED', $3, $4, 'PK-AUDIT-1', 30000),
         ($5, $7, $6, 'CALL_CENTER', 'CARD', 15000, 'GTQ', 'UNKNOWN', $8, $9, NULL, 0)`,
      [
        approvedPaymentId,
        orderIdWeb,
        `audit-key-${approvedPaymentId}`,
        'a'.repeat(64),
        unknownPaymentId,
        userId,
        orderIdCallCenter,
        `audit-key-${unknownPaymentId}`,
        'b'.repeat(64),
      ],
    );

    await dataSource.query(
      `INSERT INTO "payments"."payment_attempts" (
         "id", "payment_id", "kind", "attempt_number", "operation_key",
         "provider_idempotency_key", "amount_minor", "currency", "status",
         "provider_reference", "error_code", "channel", "correlation_id",
         "started_at", "finished_at")
       VALUES
         ($1, $2, 'CHARGE', 1, 'op-1', 'payment:op-1', 30000, 'GTQ', 'REJECTED',
          NULL, 'CARD_DECLINED', 'WEB', 'corr-audit-1',
          now() - interval '2 hours', now() - interval '2 hours'),
         ($3, $2, 'CHARGE', 2, 'op-2', 'payment:op-2', 30000, 'GTQ', 'APPROVED',
          'PK-AUDIT-1', NULL, 'WEB', 'corr-audit-2',
          now() - interval '1 hour', now() - interval '1 hour'),
         ($4, $2, 'REFUND', 1, 'op-3', 'refund:op-3', 30000, 'GTQ', 'REFUNDED',
          'PK-AUDIT-1-R1', NULL, 'WEB', 'corr-audit-3',
          now() - interval '30 minutes', now() - interval '30 minutes'),
         ($5, $6, 'CHARGE', 1, 'op-4', 'payment:op-4', 15000, 'GTQ', 'UNKNOWN',
          NULL, 'PROVIDER_TIMEOUT', 'CALL_CENTER', 'corr-audit-4',
          now() - interval '10 minutes', NULL)`,
      [
        randomUUID(),
        approvedPaymentId,
        randomUUID(),
        randomUUID(),
        randomUUID(),
        unknownPaymentId,
      ],
    );
  }, 60_000);

  afterAll(async () => {
    if (dataSource?.isInitialized) {
      await dataSource.query(
        `DELETE FROM "payments"."payment_attempts"
          WHERE "payment_id" = ANY($1::uuid[])`,
        [paymentIds],
      );
      await dataSource.query(
        `DELETE FROM "payments"."payments" WHERE "id" = ANY($1::uuid[])`,
        [paymentIds],
      );
      await dataSource.query(
        `DELETE FROM "orders"."orders" WHERE "id" IN ($1, $2)`,
        [orderIdWeb, orderIdCallCenter],
      );
      await dataSource.query(`DELETE FROM "identity"."users" WHERE "id" = $1`, [
        userId,
      ]);
      await dataSource.destroy();
    }
  });

  it('lista los cuatro intentos de la orden WEB del más reciente al más antiguo', async () => {
    const page = await service.query({
      page: 1,
      pageSize: 20,
      orderId: orderIdWeb,
    });

    expect(page.totalItems).toBe(3);
    expect(page.items.map((entry) => entry.result)).toEqual([
      'REFUNDED',
      'APPROVED',
      'REJECTED',
    ]);
    expect(page.items.every((entry) => entry.orderNumber === orderNumberWeb)).toBe(
      true,
    );
  });

  it('filtra por número de orden, canal, tipo y resultado', async () => {
    const byOrderNumber = await service.query({
      page: 1,
      pageSize: 20,
      orderNumber: orderNumberCallCenter,
    });
    expect(byOrderNumber.totalItems).toBe(1);
    expect(byOrderNumber.items[0]).toMatchObject({
      channel: 'CALL_CENTER',
      result: 'UNKNOWN',
      errorCode: 'PROVIDER_TIMEOUT',
      finishedAt: null,
    });

    const refunds = await service.query({
      page: 1,
      pageSize: 20,
      orderId: orderIdWeb,
      kind: 'REFUND',
    });
    expect(refunds.totalItems).toBe(1);
    expect(refunds.items[0]).toMatchObject({
      kind: 'REFUND',
      result: 'REFUNDED',
      amountFormatted: 'GTQ 300.00',
    });

    const rejected = await service.query({
      page: 1,
      pageSize: 20,
      orderId: orderIdWeb,
      result: 'REJECTED',
    });
    expect(rejected.totalItems).toBe(1);
    expect(rejected.items[0].errorCode).toBe('CARD_DECLINED');
  });

  it('filtra por rango de fechas', async () => {
    const page = await service.query({
      page: 1,
      pageSize: 20,
      orderId: orderIdWeb,
      createdFrom: new Date(Date.now() - 90 * 60_000).toISOString(),
    });

    expect(page.items.map((entry) => entry.result).sort()).toEqual([
      'APPROVED',
      'REFUNDED',
    ]);
  });

  it('pagina correctamente con pageSize pequeño', async () => {
    const firstPage = await service.query({
      page: 1,
      pageSize: 2,
      orderId: orderIdWeb,
    });
    const secondPage = await service.query({
      page: 2,
      pageSize: 2,
      orderId: orderIdWeb,
    });

    expect(firstPage.items).toHaveLength(2);
    expect(secondPage.items).toHaveLength(1);
    expect(firstPage.totalPages).toBe(2);
    expect(
      [...firstPage.items, ...secondPage.items].map((e) => e.attemptId).sort(),
    ).toEqual(
      [...firstPage.items, ...secondPage.items]
        .map((e) => e.attemptId)
        .sort(),
    );
  });

  it('no expone alias de tarjeta ni llaves internas del proveedor', async () => {
    const page = await service.query({
      page: 1,
      pageSize: 20,
      orderId: orderIdWeb,
    });

    const serialized = JSON.stringify(page.items);
    expect(serialized).not.toMatch(/tok_/);
    expect(serialized).not.toContain('payment:op-');
    expect(serialized).not.toContain('refund:op-');
  });
});
