/**
 * Sonda E2E local: dos compras pagadas -> outbox -> worker -> ERP -> crédito.
 * Solo se ejecuta en el compose local con ERP_CREDIT_E2E_CONFIRM=YES.
 */
import { randomUUID } from 'node:crypto';
import pg from 'pg';

const { Client } = pg;
const apiUrl = process.env.ERP_CREDIT_E2E_API_URL ?? 'http://api:3000';
const erpUrl = process.env.ERP_CREDIT_E2E_ERP_URL ?? 'http://erp:3000';
if (
  process.env.ERP_CREDIT_E2E_CONFIRM !== 'YES' ||
  process.env.DB_HOST !== 'postgres' ||
  process.env.DB_NAME !== 'sgo' ||
  apiUrl !== 'http://api:3000' ||
  erpUrl !== 'http://erp:3000'
) {
  throw new Error('La sonda solo acepta el compose local confirmado.');
}
if (!process.env.ERP_CREDIT_E2E_STOCK_PASSWORD) {
  throw new Error('Falta ERP_CREDIT_E2E_STOCK_PASSWORD.');
}

const db = new Client({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT ?? 5432),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
});
const runId = randomUUID().slice(0, 8);
const correlationId = `erp-credit-e2e-${runId}`;
const started = Date.now();

async function request(path, { method = 'GET', token, body, idempotencyKey } = {}) {
  const response = await fetch(`${apiUrl}${path}`, {
    method,
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {}),
      'x-correlation-id': correlationId,
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20000),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(`${method} ${path}: HTTP ${response.status} (${result?.code ?? result?.title ?? 'sin detalle'})`);
  }
  return result;
}

async function waitForJobs(orderIds) {
  const deadline = Date.now() + 180000;
  const jobTypes = [
    'erp.customer-sale-registration.v1',
    'erp.customer-payment-registration.v1',
  ];
  for (;;) {
    const { rows } = await db.query(
      `SELECT aggregate_id, job_type, status
         FROM integration.outbox_jobs
        WHERE aggregate_id = ANY($1::text[]) AND job_type = ANY($2::text[])`,
      [orderIds, jobTypes],
    );
    const states = rows.map((row) => `${row.aggregate_id}:${row.job_type}:${row.status}`);
    if (rows.some((row) => row.status === 'DEAD_LETTER')) {
      throw new Error(`Un job ERP llegó a DEAD_LETTER: ${states.join(', ')}`);
    }
    if (rows.length === orderIds.length * jobTypes.length && rows.every((row) => row.status === 'SUCCESS')) {
      return rows;
    }
    if (Date.now() >= deadline) {
      throw new Error(`Timeout esperando jobs ERP: ${states.join(', ')}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

try {
  await db.connect();
  const { rows: skus } = await db.query(
    `SELECT s.id, s.code FROM catalog.skus s
       JOIN catalog.product_prices p ON p.sku_id = s.id AND p.is_current
      WHERE s.active AND p.amount > 0 AND p.amount < 50000
      ORDER BY s.code LIMIT 1`,
  );
  if (!skus[0]) throw new Error('No hay SKU activo con precio apto para crédito.');
  const sku = skus[0];

  const inventory = await request('/auth/login', {
    method: 'POST',
    body: { identifier: 'inventario@megastore.com', password: process.env.ERP_CREDIT_E2E_STOCK_PASSWORD },
  });
  await request('/inventory/movements', {
    method: 'POST', token: inventory.accessToken,
    idempotencyKey: `${correlationId}-stock`,
    body: { skuId: sku.code, locationId: 'STORE-01', type: 'INBOUND', quantity: 10, reason: `Sonda ERP crédito ${runId}` },
  });

  const client = await request('/auth/register', {
    method: 'POST',
    body: {
      email: `erp-credit-e2e-${runId}@example.com`,
      fullName: 'Cliente prueba ERP crédito',
      password: randomUUID(),
    },
  });
  const token = client.accessToken;
  const { rows: profiles } = await db.query(
    `SELECT c.id FROM identity.customers c
       JOIN identity.users u ON u.id = c.user_id
      WHERE u.email = $1`,
    [`erp-credit-e2e-${runId}@example.com`],
  );
  if (!profiles[0]) throw new Error('El registro no creó el perfil de cliente.');
  const customerId = profiles[0].id;

  const orders = [];
  for (let index = 1; index <= 2; index += 1) {
    const key = `${correlationId}-checkout-${index}`;
    await request('/carts/current', { method: 'DELETE', token });
    await request('/carts/current/items', {
      method: 'POST', token, body: { skuId: sku.id, quantity: 1 },
    });
    const checkout = await request('/checkouts', {
      method: 'POST', token, idempotencyKey: key,
      body: {
        paymentMode: 'PAYKLIK', channel: 'WEB',
        delivery: { method: 'STORE_PICKUP', storeLocationId: 'STORE-01', recipientName: 'Cliente prueba ERP crédito' },
      },
    });
    const orderId = checkout?.order?.id;
    if (!orderId) throw new Error(`Checkout ${index} sin id de orden.`);
    orders.push(orderId);
    const payment = await request(`/orders/${orderId}/payments`, {
      method: 'POST', token, idempotencyKey: `${key}-payment`,
      body: { method: 'CARD', paymentToken: 'tok_load_visa' },
    });
    if (payment?.status !== 'APPROVED') {
      throw new Error(`Pago ${index} no aprobado: ${payment?.status ?? 'sin estado'}`);
    }
  }

  const jobs = await waitForJobs(orders);
  const historyResponse = await fetch(`${erpUrl}/customers/${customerId}/credit-history`, {
    signal: AbortSignal.timeout(5000),
  });
  if (!historyResponse.ok) throw new Error(`Historial ERP: HTTP ${historyResponse.status}`);
  const history = await historyResponse.json();
  if (history.purchases?.orderCount < 2 || history.payments?.paidOnTimeCount < 2) {
    throw new Error('El ERP no registró las dos compras y los dos pagos.');
  }

  await request('/carts/current', { method: 'DELETE', token });
  await request('/carts/current/items', {
    method: 'POST', token, body: { skuId: sku.id, quantity: 1 },
  });
  const eligibility = await request('/checkouts/credit-eligibility', { token });
  await request('/carts/current', { method: 'DELETE', token });
  if (eligibility?.status !== 'ELIGIBLE' || eligibility.policyVersion !== 'v1.1.0') {
    throw new Error(`Elegibilidad inesperada: ${eligibility?.status ?? 'sin estado'} (${eligibility?.policyVersion ?? 'sin versión'}).`);
  }
  console.log(JSON.stringify({
    result: 'PASS',
    orders: orders.length,
    erpJobsSuccess: jobs.length,
    erpPurchases: history.purchases.orderCount,
    erpPaidOnTime: history.payments.paidOnTimeCount,
    eligibility: eligibility.status,
    policyVersion: eligibility.policyVersion,
    elapsedSeconds: Math.round((Date.now() - started) / 1000),
  }));
} finally {
  await db.end().catch(() => {});
}
