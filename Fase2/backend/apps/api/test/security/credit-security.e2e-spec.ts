import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { RoleName } from '@sgo/contracts';
import {
  CREDIT_INCIDENT_COUNTER_PORT,
  CreditStore,
  type CreditIncidentCounterPort,
} from '@sgo/credit';
import {
  authHeader,
  bootstrapSecurityApp,
  teardownSecurityApp,
  type SecurityTestContext,
  type SecurityTestUser,
} from './support/security-app.js';

/**
 * SGO3-14 — Checkout y crédito: acceso cruzado (SEC1), sesión y rol (SEC2),
 * manipulación del cuerpo (SEC3), llaves de idempotencia ajenas o reutilizadas
 * (SEC4) y entradas inválidas (SEC5). Informe:
 * Fase3/docs/seguridad-credito-informe.md. Solo pruebas en modalidad PayKlik:
 * la elegibilidad de crédito depende del historial del ERP.
 */
const securityDescribe =
  process.env.RUN_OUTBOX_POSTGRES_E2E === 'true' ? describe : describe.skip;

const LOCATION_ID = 'DC-01';
const PRICE = '120.00';

securityDescribe('Seguridad del checkout y del crédito (SGO3-14)', () => {
  let ctx: SecurityTestContext;
  let clientA: SecurityTestUser;
  let clientB: SecurityTestUser;
  const categoryId = randomUUID();
  const productId = randomUUID();
  const skuId = randomUUID();

  beforeAll(async () => {
    ctx = await bootstrapSecurityApp();
    clientA = await ctx.createUser('CLIENT');
    clientB = await ctx.createUser('CLIENT');
    await ctx.dataSource.query(
      `INSERT INTO "catalog"."categories" ("id", "name", "slug")
       VALUES ($1, 'Categoría seguridad crédito', $2)`,
      [categoryId, `categoria-sec-credito-${categoryId.slice(0, 8)}`],
    );
    await ctx.dataSource.query(
      `INSERT INTO "catalog"."products" ("id", "category_id", "name", "slug", "description")
       VALUES ($1, $2, 'Producto seguridad crédito', $3, 'Producto de prueba SGO3-14')`,
      [productId, categoryId, `producto-sec-credito-${productId.slice(0, 8)}`],
    );
    await ctx.dataSource.query(
      `INSERT INTO "catalog"."skus" ("id", "product_id", "code", "name")
       VALUES ($1, $2, $3, 'SKU seguridad crédito')`,
      [skuId, productId, `SKU-SEC-${skuId.slice(0, 8)}`],
    );
    await ctx.dataSource.query(
      `INSERT INTO "catalog"."product_prices" ("sku_id", "amount", "currency", "is_current")
       VALUES ($1, $2, 'GTQ', true)`,
      [skuId, PRICE],
    );
    await ctx.dataSource.query(
      `INSERT INTO "inventory"."inventory_balances" ("sku_id", "location_id", "physical", "reserved")
       VALUES ($1, $2, 50, 0)`,
      [skuId, LOCATION_ID],
    );
  }, 60_000);

  afterAll(async () => {
    const userIds = ctx.cleanupUserIds;
    await ctx.dataSource.query(
      `DELETE FROM "inventory"."inventory_movements"
        WHERE "sku_id" = $1 OR "actor_user_id" = ANY($2::uuid[])`,
      [skuId, userIds],
    );
    await ctx.dataSource.query(
      `DELETE FROM "inventory"."reservations" WHERE "customer_id" = ANY($1::uuid[])`,
      [userIds],
    );
    await ctx.dataSource.query(
      `DELETE FROM "integration"."outbox_jobs"
        WHERE "aggregate_id" IN (
          SELECT "id"::text FROM "orders"."orders" WHERE "customer_id" = ANY($1::uuid[]))`,
      [userIds],
    );
    await ctx.dataSource.query(
      `DELETE FROM "credit"."credit_applications" WHERE "customer_id" = ANY($1::uuid[])`,
      [userIds],
    );
    await ctx.dataSource.query(
      `DELETE FROM "support"."incidents" WHERE "customer_id" = ANY($1::uuid[])`,
      [userIds],
    );
    await ctx.dataSource.query(
      `DELETE FROM "orders"."orders" WHERE "customer_id" = ANY($1::uuid[])`,
      [userIds],
    );
    await ctx.dataSource.query(`DELETE FROM "cart"."cart_items" WHERE "sku_id" = $1`, [
      skuId,
    ]);
    await ctx.dataSource.query(
      `DELETE FROM "inventory"."inventory_balances" WHERE "sku_id" = $1`,
      [skuId],
    );
    await ctx.dataSource.query(`DELETE FROM "catalog"."skus" WHERE "id" = $1`, [skuId]);
    await ctx.dataSource.query(`DELETE FROM "catalog"."products" WHERE "id" = $1`, [
      productId,
    ]);
    await ctx.dataSource.query(`DELETE FROM "catalog"."categories" WHERE "id" = $1`, [
      categoryId,
    ]);
    await teardownSecurityApp(ctx);
  });

  // Datos ficticios de entrega: no deben aparecer en respuestas para otro cliente.
  const delivery = {
    method: 'HOME_DELIVERY',
    recipientName: 'Ana Victima Prueba',
    phone: '55550123',
    addressLine: 'Calle Ficticia 1-23 Zona 1',
    city: 'Guatemala',
    department: 'Guatemala',
  };
  const checkoutBody = (overrides: Record<string, unknown> = {}) => ({
    channel: 'WEB',
    delivery,
    ...overrides,
  });

  const http = () => request(ctx.app.getHttpServer());

  async function fillCart(user: SecurityTestUser, quantity = 1): Promise<void> {
    await http().delete('/carts/current').set(...authHeader(user));
    const added = await http()
      .post('/carts/current/items')
      .set(...authHeader(user))
      .send({ skuId, quantity });
    expect(added.status).toBeLessThan(300);
  }

  async function checkout(
    user: SecurityTestUser,
    body: Record<string, unknown>,
    key: string = randomUUID(),
  ) {
    return http()
      .post('/checkouts')
      .set(...authHeader(user))
      .set('Idempotency-Key', key)
      .send(body);
  }

  async function reserve(user: SecurityTestUser): Promise<string> {
    const created = await http()
      .post('/reservations')
      .set(...authHeader(user))
      .set('Idempotency-Key', randomUUID())
      .send({});
    expect(created.status).toBe(201);
    return created.body.id as string;
  }

  async function orderOf(user: SecurityTestUser): Promise<string> {
    await fillCart(user);
    const created = await checkout(user, checkoutBody());
    expect(created.status).toBe(201);
    return created.body.order.id as string;
  }

  async function reservationStatus(id: string): Promise<string> {
    const [row] = await ctx.dataSource.query(
      `SELECT "status" FROM "inventory"."reservations" WHERE "id" = $1`,
      [id],
    );
    return row.status as string;
  }

  async function ordersWithKey(key: string): Promise<number> {
    const [row] = await ctx.dataSource.query(
      `SELECT count(*)::int AS total FROM "orders"."orders" WHERE "idempotency_key" = $1`,
      [key],
    );
    return row.total as number;
  }

  describe('SEC1 acceso cruzado', () => {
    it('el cliente A no consulta la solicitud de crédito de la orden de B (403)', async () => {
      const orderId = await orderOf(clientB);

      const response = await http()
        .get(`/checkouts/orders/${orderId}/credit-application`)
        .set(...authHeader(clientA));

      expect(response.status).toBe(403);
    });

    it('el cliente A no pasa a PayKlik la orden de B (403)', async () => {
      const orderId = await orderOf(clientB);

      const response = await http()
        .post(`/checkouts/orders/${orderId}/switch-to-payklik`)
        .set(...authHeader(clientA));

      expect(response.status).toBe(403);
    });

    it('el cliente A no usa la reserva de B: 409 y la reserva de B queda intacta', async () => {
      await fillCart(clientB);
      const reservationB = await reserve(clientB);
      await fillCart(clientA);
      const key = randomUUID();

      const response = await checkout(
        clientA,
        checkoutBody({ reservationId: reservationB }),
        key,
      );

      expect(response.status).toBe(409);
      expect(await reservationStatus(reservationB)).toBe('ACTIVE');
      expect(await ordersWithKey(key)).toBe(0);
    });
  });

  describe('SEC2 sesión y rol', () => {
    it('sin token, el checkout y la solicitud de crédito responden 401', async () => {
      const post = await http().post('/checkouts').send(checkoutBody());
      const get = await http().get(`/checkouts/orders/${randomUUID()}/credit-application`);

      expect(post.status).toBe(401);
      expect(get.status).toBe(401);
    });

    it.each(['INVENTORY', 'LOGISTICS', 'FINANCE'] as RoleName[])(
      'el rol %s no hace checkout ni consulta solicitudes de crédito (403)',
      async (role) => {
        const user = await ctx.createUser(role);

        const post = await http()
          .post('/checkouts')
          .set(...authHeader(user))
          .set('Idempotency-Key', randomUUID())
          .send(checkoutBody());
        const get = await http()
          .get(`/checkouts/orders/${randomUUID()}/credit-application`)
          .set(...authHeader(user));

        expect(post.status).toBe(403);
        expect(get.status).toBe(403);
      },
    );

    it('solo ADMIN controla el simulador ERP: un cliente recibe 403', async () => {
      const scenario = await http()
        .put('/admin/erp-simulator/scenario')
        .set(...authHeader(clientA))
        .send({ scenario: 'HTTP_500' });
      const reset = await http()
        .post('/admin/erp-simulator/reset')
        .set(...authHeader(clientA));

      expect(scenario.status).toBe(403);
      expect(reset.status).toBe(403);
    });
  });

  describe('SEC3 manipulación del cuerpo', () => {
    it('customerId, monto, moneda y estado del cuerpo se ignoran', async () => {
      await fillCart(clientA);

      const response = await checkout(
        clientA,
        checkoutBody({
          customerId: clientB.id,
          amount: { amountMinor: 1, currency: 'USD' },
          total: { amountMinor: 1, currency: 'USD' },
          currency: 'USD',
          status: 'PAID',
        }),
      );

      expect(response.status).toBe(201);
      expect(response.body.order).toMatchObject({
        customerId: clientA.id,
        status: 'PENDING_PAYMENT',
        total: { amountMinor: 12000, currency: 'GTQ' },
      });
    });

    it('un reservationId inventado se rechaza (409) y no se crea la orden', async () => {
      await fillCart(clientA);
      const key = randomUUID();

      const response = await checkout(
        clientA,
        checkoutBody({ reservationId: randomUUID() }),
        key,
      );

      expect(response.status).toBe(409);
      expect(await ordersWithKey(key)).toBe(0);
    });

    it('una reserva propia ya liberada se rechaza (409) y no se crea la orden', async () => {
      await fillCart(clientA);
      const reservation = await reserve(clientA);
      const released = await http()
        .post(`/reservations/${reservation}/release`)
        .set(...authHeader(clientA));
      expect(released.status).toBe(200);
      const key = randomUUID();

      const response = await checkout(clientA, checkoutBody({ reservationId: reservation }), key);

      expect(response.status).toBe(409);
      expect(await ordersWithKey(key)).toBe(0);
    });

    it('la reserva propia ACTIVE se acepta y queda consumida por la orden', async () => {
      await fillCart(clientA);
      const reservation = await reserve(clientA);

      const response = await checkout(clientA, checkoutBody({ reservationId: reservation }));

      expect(response.status).toBe(201);
      expect(response.body.order.reservationId).toBe(reservation);
      expect(await reservationStatus(reservation)).toBe('CONSUMED');
    });
  });

  describe('SEC4 llave de idempotencia', () => {
    it('la llave de otro cliente responde 409 sin datos de su orden', async () => {
      await fillCart(clientB);
      const key = randomUUID();
      const original = await checkout(clientB, checkoutBody(), key);
      expect(original.status).toBe(201);
      await fillCart(clientA);

      const response = await checkout(
        clientA,
        checkoutBody({ delivery: { ...delivery, recipientName: 'Otro cliente' } }),
        key,
      );

      expect(response.status).toBe(409);
      const body = JSON.stringify(response.body);
      for (const leaked of [
        original.body.order.id,
        delivery.recipientName,
        delivery.phone,
        delivery.addressLine,
      ]) {
        expect(body).not.toContain(leaked);
      }
      expect(await ordersWithKey(key)).toBe(1);
    });

    it('el mismo cliente con la misma llave y otra solicitud recibe 409', async () => {
      await fillCart(clientA);
      const key = randomUUID();
      expect((await checkout(clientA, checkoutBody(), key)).status).toBe(201);

      const response = await checkout(
        clientA,
        checkoutBody({ delivery: { ...delivery, addressLine: 'Otra dirección 4-56' } }),
        key,
      );

      expect(response.status).toBe(409);
    });

    it('el mismo cliente con la misma llave y la misma solicitud recibe su orden original', async () => {
      await fillCart(clientA);
      const key = randomUUID();
      const first = await checkout(clientA, checkoutBody(), key);
      expect(first.status).toBe(201);

      const replay = await checkout(clientA, checkoutBody(), key);

      expect(replay.status).toBe(201);
      expect(replay.body.order.id).toBe(first.body.order.id);
      expect(await ordersWithKey(key)).toBe(1);
    });
  });

  describe('SEC5 entradas inválidas', () => {
    it('un orderId con formato inválido en las rutas de crédito responde 400, no 500', async () => {
      const get = await http()
        .get('/checkouts/orders/no-es-un-uuid/credit-application')
        .set(...authHeader(clientA));
      const post = await http()
        .post('/checkouts/orders/no-es-un-uuid/switch-to-payklik')
        .set(...authHeader(clientA));

      expect(get.status).toBe(400);
      expect(post.status).toBe(400);
    });

    it('el checkout sin Idempotency-Key se rechaza con 400', async () => {
      await fillCart(clientA);

      const response = await http()
        .post('/checkouts')
        .set(...authHeader(clientA))
        .send(checkoutBody());

      expect(response.status).toBe(400);
    });

    it('un JSON malformado se rechaza con 400', async () => {
      const response = await http()
        .post('/checkouts')
        .set(...authHeader(clientA))
        .set('Idempotency-Key', randomUUID())
        .set('Content-Type', 'application/json')
        .send('{"channel": "WEB", "delivery": ');

      expect(response.status).toBe(400);
    });

    // Un cuerpo de más de 100 KB hoy responde 500 (H-20): se demuestra con
    // Fase3/security/repro/h20-payload-too-large.mjs, fuera de esta suite.
  });

  describe('H-02 id canónico del crédito (users.id) y clave del ERP (customers.id)', () => {
    /** Orden mínima del cliente, insertada directamente para no depender del ERP. */
    async function seedOrder(owner: SecurityTestUser): Promise<string> {
      const orderId = randomUUID();
      await ctx.dataSource.query(
        `INSERT INTO "orders"."orders"
           ("id", "order_number", "customer_id", "channel", "total_amount", "total_currency", "status")
         VALUES ($1, $2, $3, 'WEB', 120.00, 'GTQ', 'CREDIT_PENDING')`,
        [orderId, `ORD-SEC-${orderId.slice(0, 8)}`, owner.id],
      );
      return orderId;
    }

    /** Solicitud como la crea el checkout: guarda users.id. */
    async function seedApplication(owner: SecurityTestUser, orderId: string): Promise<string> {
      const applicationId = randomUUID();
      await ctx.dataSource.query(
        `INSERT INTO "credit"."credit_applications"
           ("id", "order_id", "customer_id", "amount_minor", "currency",
            "idempotency_key", "request_fingerprint", "correlation_id")
         VALUES ($1, $2, $3, 12000, 'GTQ', $4, $5, 'corr-sec-credito')`,
        [applicationId, orderId, owner.id, `sec-${applicationId}`, '0'.repeat(64)],
      );
      return applicationId;
    }

    it('la solicitud se carga con la clave del ERP del perfil de cliente', async () => {
      const applicationId = await seedApplication(clientA, await seedOrder(clientA));

      const record = await ctx.app.get(CreditStore, { strict: false }).findById(applicationId);

      expect(record?.customerId).toBe(clientA.id);
      expect(record?.erpCustomerId).toBe(clientA.customerId);
    });

    it('las incidencias del cliente se cuentan con su users.id y con su customers.id', async () => {
      const orderId = await seedOrder(clientA);
      await ctx.dataSource.query(
        `INSERT INTO "support"."incidents" ("incident_number", "order_id", "customer_id", "type", "reason")
         VALUES ($1, $2, $3, 'DAMAGED', 'Incidencia de prueba SGO3-14')`,
        [`INC-SEC-${orderId.slice(0, 8)}`, orderId, clientA.id],
      );
      const counter = ctx.app.get<CreditIncidentCounterPort>(CREDIT_INCIDENT_COUNTER_PORT, {
        strict: false,
      });
      const since = new Date(Date.now() - 86_400_000);

      expect(await counter.countIncidentsSince(clientA.id, since)).toBe(1);
      expect(await counter.countIncidentsSince(clientA.customerId!, since)).toBe(1);
      expect(await counter.countIncidentsSince(clientB.customerId!, since)).toBe(0);
    });

    it('GET credit-application devuelve la solicitud a su dueño y 403 a otro cliente', async () => {
      const orderId = await seedOrder(clientA);
      const applicationId = await seedApplication(clientA, orderId);

      const owner = await http()
        .get(`/checkouts/orders/${orderId}/credit-application`)
        .set(...authHeader(clientA));
      const other = await http()
        .get(`/checkouts/orders/${orderId}/credit-application`)
        .set(...authHeader(clientB));

      expect(owner.status).toBe(200);
      expect(owner.body).toMatchObject({ applicationId, orderId, status: 'PENDING_EVALUATION' });
      // Privacidad: sin reglas internas, puntaje ni historial crudo del ERP.
      const body = JSON.stringify(owner.body).toLowerCase();
      for (const internal of ['decision_checks', 'decisionchecks', 'checks', 'score', 'purchases', 'payments', 'unpaid', 'history']) {
        expect(body).not.toContain(internal);
      }
      expect(other.status).toBe(403);
    });
  });
});
