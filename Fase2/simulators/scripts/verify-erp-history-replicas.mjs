/** Sonda local: dos instancias ERP comparten historial e idempotencia en PostgreSQL. */
import { randomUUID } from 'node:crypto';

if (process.env.ERP_REPLICA_E2E_CONFIRM !== 'YES') {
  throw new Error('Confirma la sonda local con ERP_REPLICA_E2E_CONFIRM=YES');
}

const hosts = ['http://erp:3000', 'http://erp-probe:3000'];
const id = randomUUID();
const customerId = `erp-replica-test-${id}`;
const orderId = `erp-order-${id}`;
const sale = { orderId, amountMinor: 10000, currency: 'GTQ', occurredAt: new Date().toISOString() };
const payment = { orderId, paidAt: new Date().toISOString() };

async function request(host, path, { body, key } = {}) {
  const response = await fetch(`${host}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(key ? { 'idempotency-key': key } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10000),
  });
  const value = await response.json();
  if (!response.ok) throw new Error(`${response.status}: ${value.message ?? 'ERP rechazó la solicitud'}`);
  return value;
}

const path = `/customers/${customerId}`;
const saleKey = `erp-sale:${orderId}:${customerId}`;
const paymentKey = `erp-payment:${orderId}:${customerId}`;
const firstSale = await request(hosts[0], `${path}/record-sale`, { body: sale, key: saleKey });
const repeatedSale = await request(hosts[1], `${path}/record-sale`, { body: sale, key: saleKey });
const firstPayment = await request(hosts[1], `${path}/record-payment`, { body: payment, key: paymentKey });
const repeatedPayment = await request(hosts[0], `${path}/record-payment`, { body: payment, key: paymentKey });
const histories = await Promise.all(hosts.map((host) => request(host, `${path}/credit-history`)));

if (firstSale.duplicate || !repeatedSale.duplicate || firstPayment.duplicate || !repeatedPayment.duplicate ||
    histories.some((history) => history.purchases?.orderCount !== 1 || history.payments?.paidOnTimeCount !== 1)) {
  throw new Error('Las instancias ERP no comparten historial e idempotencia');
}
console.log(JSON.stringify({ result: 'PASS', instances: 2, purchases: 1, payments: 1 }));
