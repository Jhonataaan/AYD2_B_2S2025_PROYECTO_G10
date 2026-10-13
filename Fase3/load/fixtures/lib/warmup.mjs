/**
 * Calentamiento de clientes de crédito (SGO3-13), por la API pública.
 *
 * La política v1.1 exige compras y pagos realizados. Por cada cliente:
 *   1. N checkouts PayKlik y sus pagos aprobados del SKU de calentamiento.
 *   2. Espera por SQL a que los jobs ERP de venta y pago lleguen a SUCCESS.
 *   3. Verifica la elegibilidad con GET /checkouts/credit-eligibility.
 *
 * El historial vive en memoria del simulador: se pierde si el ERP se reinicia.
 */
import { checkoutBody, paymentBody } from '../../k6/lib/run-data.js';

export const ERP_SALE_JOB_TYPE = 'erp.customer-sale-registration.v1';
export const ERP_PAYMENT_JOB_TYPE = 'erp.customer-payment-registration.v1';

export class WarmupError extends Error {
  constructor(message) {
    super(message);
    this.name = 'WarmupError';
  }
}

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** Llave de idempotencia de un checkout de calentamiento (formato de la API). */
export function warmupKey(runId, userIndex, checkout) {
  return `load-${runId}-warmup-u${String(userIndex + 1).padStart(5, '0')}-c${checkout}`;
}

/** Resume estados de jobs { status: count } y decide si terminó, falló o sigue. */
export function erpJobsState(rows, expected) {
  const counts = Object.fromEntries(rows.map((row) => [row.status, Number(row.count)]));
  const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const failed = (counts.DEAD_LETTER ?? 0) + (counts.FAILED ?? 0);
  if (failed > 0) return { done: true, ok: false, counts, total };
  if (total === expected && (counts.SUCCESS ?? 0) === expected) return { done: true, ok: true, counts, total };
  return { done: false, ok: false, counts, total };
}

/** Agrupa los resultados de elegibilidad por estado y motivo público. */
export function eligibilitySummary(results) {
  const byStatus = {};
  for (const result of results) {
    const key = result.status === 'ELIGIBLE' ? 'ELIGIBLE' : `${result.status}:${(result.reasons ?? []).join('+') || 'sin_motivo'}`;
    byStatus[key] = (byStatus[key] ?? 0) + 1;
  }
  return byStatus;
}

async function emptyCart(api, token, correlationId) {
  await api.request('DELETE', '/carts/current', { token, correlationId });
}

/** 1. Checkouts y pagos aprobados. Devuelve los ids de orden creados. */
export async function warmupCheckouts({ api, runId, emails, password, sku, quantity, location, checkoutsPerUser, log }) {
  const orderIds = [];
  for (const [index, email] of emails.entries()) {
    const token = await api.login(email, password);
    for (let checkout = 1; checkout <= checkoutsPerUser; checkout += 1) {
      const key = warmupKey(runId, index, checkout);
      await emptyCart(api, token, key);
      await api.request('POST', '/carts/current/items', { token, correlationId: key, body: { skuId: sku.skuId, quantity } });
      const result = await api.request('POST', '/checkouts', {
        token, idempotencyKey: key, correlationId: key, body: checkoutBody('PAYKLIK', location),
      });
      if (!result?.order?.id) throw new WarmupError(`El checkout de calentamiento ${key} no devolvió el id de la orden.`);
      orderIds.push(result.order.id);
      const payment = await api.request('POST', `/orders/${result.order.id}/payments`, {
        token, idempotencyKey: `${key}-payment`, correlationId: key, body: paymentBody(),
      });
      if (payment?.status !== 'APPROVED') {
        throw new WarmupError(`El pago de calentamiento ${key} no quedó APPROVED (estado: ${payment?.status ?? 'desconocido'}).`);
      }
    }
    if ((index + 1) % 10 === 0 || index + 1 === emails.length) log(`    calentamiento: ${index + 1}/${emails.length} clientes`);
  }
  return orderIds;
}

/** 2. Espera a que un tipo de job ERP de esas órdenes llegue a SUCCESS. */
async function waitErpJobs({ db, orderIds, jobType, label, timeoutMs, pollMs = 2000, log }) {
  const started = Date.now();
  let state;
  for (;;) {
    const rows = db.query(`
      SELECT status, count(*)::int AS count
        FROM integration.outbox_jobs
       WHERE job_type = :'job_type'
         AND aggregate_id::text IN (SELECT jsonb_array_elements_text(:'order_ids'::jsonb))
       GROUP BY status
    `, { job_type: jobType, order_ids: orderIds });
    state = erpJobsState(rows, orderIds.length);
    if (state.done) break;
    if (Date.now() - started > timeoutMs) break;
    await sleep(pollMs);
  }
  const seconds = Math.round((Date.now() - started) / 100) / 10;
  if (!state.ok) {
    throw new WarmupError(`Los jobs ERP de ${label} del calentamiento no llegaron a SUCCESS en ${seconds} s (esperados ${orderIds.length}; estados: ${JSON.stringify(state.counts)}).`);
  }
  log(`    ${label} al ERP: ${orderIds.length} en SUCCESS tras ${seconds} s`);
  return { jobs: orderIds.length, waitedSeconds: seconds, counts: state.counts };
}

export function waitErpSales(options) {
  return waitErpJobs({ ...options, jobType: ERP_SALE_JOB_TYPE, label: 'ventas' });
}

export function waitErpPayments(options) {
  return waitErpJobs({ ...options, jobType: ERP_PAYMENT_JOB_TYPE, label: 'pagos' });
}

/**
 * 3. Elegibilidad de cada cliente. El endpoint evalúa el carrito actual, así que
 * se agrega una unidad del SKU que se comprará y se vacía el carrito después.
 */
export async function checkEligibility({ api, emails, password, sku, quantity, runId }) {
  const results = [];
  for (const [index, email] of emails.entries()) {
    const token = await api.login(email, password);
    const key = `load-${runId}-eligibility-u${String(index + 1).padStart(5, '0')}`;
    await emptyCart(api, token, key);
    await api.request('POST', '/carts/current/items', { token, correlationId: key, body: { skuId: sku.skuId, quantity } });
    const result = await api.request('GET', '/checkouts/credit-eligibility', { token, correlationId: key });
    await emptyCart(api, token, key);
    results.push({ status: result?.status ?? 'SIN_ESTADO', reasons: result?.publicReasonCodes ?? [] });
  }
  return eligibilitySummary(results);
}

/** Lanza WarmupError si algún cliente de crédito no es ELIGIBLE. */
export function assertAllEligible(summary, expected) {
  if ((summary.ELIGIBLE ?? 0) !== expected) {
    throw new WarmupError(`Solo ${summary.ELIGIBLE ?? 0} de ${expected} clientes de crédito son elegibles: ${JSON.stringify(summary)}.`);
  }
}
