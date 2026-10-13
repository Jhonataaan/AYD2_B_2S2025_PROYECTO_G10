/**
 * Decisiones de crédito y backlog del outbox de una corrida, por SQL (SGO3-13).
 *
 * Por el defecto del id del checkout, la solicitud de crédito no se crea en el
 * checkout: la crea el barrido de recuperación del worker tras
 * CREDIT_ORPHAN_ORDER_SECONDS (120 s), con su intervalo (60 s) y a lo sumo
 * CREDIT_RECOVERY_BATCH_SIZE (25) órdenes por pasada. Las decisiones llegan
 * minutos después de que k6 termina, así que run-profile las espera aquí antes
 * de verificar y de limpiar.
 *
 * Órdenes de crédito de la corrida: las del checkout de k6 (Idempotency-Key
 * load-<runId>-v<vu>-i<iter>-checkout, ver k6/lib/http.js) cuyo estado inicial
 * fue CREDIT_PENDING. Las del calentamiento (load-<runId>-warmup-...) quedan
 * fuera: son compras PayKlik pagadas de preparación.
 */
import { assertRunId } from '../fixtures/lib/plan.mjs';

export const ORDER_PLACED_JOB_TYPE = 'orders.order-placed.v1';
export const PENDING_APPLICATION = 'PENDING_EVALUATION';

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** Prefijo exacto de las llaves de checkout de k6 de la corrida. */
export function k6CheckoutPrefix(runId) {
  return `load-${assertRunId(runId)}-v`;
}

const CREDIT_ORDERS_CTE = `
  WITH o AS (
    SELECT o.id, o.status, o.created_at
      FROM orders.orders o
     WHERE starts_with(o.idempotency_key, :'prefix')
       AND EXISTS (SELECT 1 FROM orders.order_status_history h
                    WHERE h.order_id = o.id AND h.previous_status IS NULL AND h.new_status = 'CREDIT_PENDING')
  )`;

/** Conteo de órdenes de crédito de la corrida y cuántas siguen sin decidir. */
export function pollDecisions(db, runId) {
  const [row] = db.query(`${CREDIT_ORDERS_CTE}
    SELECT count(*)::int AS total,
           count(*) FILTER (WHERE o.status = 'CREDIT_PENDING' OR a.status = '${PENDING_APPLICATION}')::int AS pending
      FROM o LEFT JOIN credit.credit_applications a ON a.order_id = o.id
  `, { prefix: k6CheckoutPrefix(runId) });
  return { total: row?.total ?? 0, pending: row?.pending ?? 0 };
}

/**
 * Espera hasta que no queden pendientes o se agote maxSeconds. shouldStop()
 * permite cortarla (Ctrl+C). Devuelve cómo terminó la espera.
 */
export async function waitDecisions(db, runId, { maxSeconds, pollSeconds = 10, log = () => {}, shouldStop = () => false }) {
  const started = Date.now();
  let state = pollDecisions(db, runId);
  if (state.total === 0) return { ...state, waitedSeconds: 0, timedOut: false, interrupted: false };
  log(`  decisiones de crédito: ${state.total - state.pending}/${state.total} decididas; esperando (máx. ${maxSeconds} s)`);
  let last = state.pending;
  while (state.pending > 0) {
    const elapsed = (Date.now() - started) / 1000;
    if (elapsed >= maxSeconds) return { ...state, waitedSeconds: Math.round(elapsed), timedOut: true, interrupted: false };
    if (shouldStop()) return { ...state, waitedSeconds: Math.round(elapsed), timedOut: false, interrupted: true };
    await sleep(Math.min(pollSeconds, Math.max(1, maxSeconds - elapsed)) * 1000);
    state = pollDecisions(db, runId);
    if (state.pending !== last) {
      log(`  decisiones de crédito: ${state.total - state.pending}/${state.total} a los ${Math.round((Date.now() - started) / 1000)} s`);
      last = state.pending;
    }
  }
  return { ...state, waitedSeconds: Math.round((Date.now() - started) / 1000), timedOut: false, interrupted: false };
}

/** Distribución de decisiones y tiempos en dos tramos, solo sobre las decididas. */
export function decisionDetails(db, runId) {
  const params = { prefix: k6CheckoutPrefix(runId) };
  const distribution = db.query(`${CREDIT_ORDERS_CTE}
    SELECT coalesce(a.status, 'SIN_SOLICITUD') AS application_status,
           o.status AS order_status,
           coalesce(a.public_reason_codes::text, '[]') AS reasons,
           count(*)::int AS count
      FROM o LEFT JOIN credit.credit_applications a ON a.order_id = o.id
     GROUP BY 1, 2, 3
     ORDER BY 4 DESC, 1, 2, 3
  `, params);
  const [timings] = db.query(`${CREDIT_ORDERS_CTE}, d AS (
      SELECT extract(epoch FROM a.created_at - o.created_at) AS order_to_application,
             extract(epoch FROM a.decided_at - a.created_at) AS application_to_decision
        FROM o JOIN credit.credit_applications a ON a.order_id = o.id
       WHERE a.decided_at IS NOT NULL
    )
    SELECT count(*)::int AS decided,
           percentile_cont(0.5) WITHIN GROUP (ORDER BY order_to_application) AS ota_p50,
           percentile_cont(0.95) WITHIN GROUP (ORDER BY order_to_application) AS ota_p95,
           max(order_to_application) AS ota_max,
           percentile_cont(0.5) WITHIN GROUP (ORDER BY application_to_decision) AS atd_p50,
           percentile_cont(0.95) WITHIN GROUP (ORDER BY application_to_decision) AS atd_p95,
           max(application_to_decision) AS atd_max
      FROM d
  `, params);
  return { distribution, timings };
}

const seconds = (value) => (value === null || value === undefined ? null : Math.round(Number(value) * 10) / 10);

/** Reporte de decisiones a partir de la espera y del detalle (puro). */
export function buildDecisionReport(wait, details) {
  const timings = details?.timings ?? {};
  const decided = timings.decided ?? 0;
  const undecided = Math.max(0, (wait?.total ?? 0) - decided);
  const byDecision = {};
  const byReason = {};
  for (const row of details?.distribution ?? []) {
    byDecision[row.application_status] = (byDecision[row.application_status] ?? 0) + row.count;
    if (row.application_status !== 'SIN_SOLICITUD' && row.application_status !== PENDING_APPLICATION) {
      const key = `${row.application_status} ${row.reasons}`;
      byReason[key] = (byReason[key] ?? 0) + row.count;
    }
  }
  return {
    creditOrders: wait?.total ?? 0,
    decided,
    undecided,
    truncated: undecided > 0,
    waitedSeconds: wait?.waitedSeconds ?? 0,
    timedOut: Boolean(wait?.timedOut),
    interrupted: Boolean(wait?.interrupted),
    byDecision,
    byReason,
    byOrderStatus: (details?.distribution ?? []).reduce((acc, row) => {
      acc[row.order_status] = (acc[row.order_status] ?? 0) + row.count;
      return acc;
    }, {}),
    // Solo sobre las decididas; si quedan sin decidir, las cifras están truncadas.
    orderToApplicationSeconds: { p50: seconds(timings.ota_p50), p95: seconds(timings.ota_p95), max: seconds(timings.ota_max) },
    applicationToDecisionSeconds: { p50: seconds(timings.atd_p50), p95: seconds(timings.atd_p95), max: seconds(timings.atd_max) },
  };
}

/**
 * Backlog del outbox sin orders.order-placed.v1 (no tiene consumidor y siempre
 * queda PENDING): global y de las órdenes de la corrida (k6 y calentamiento).
 */
export function outboxBacklog(db, runId) {
  const params = { excluded: ORDER_PLACED_JOB_TYPE, run_prefix: `load-${assertRunId(runId)}-` };
  const global = db.query(`
    SELECT job_type, status, count(*)::int AS count, max(attempt_count)::int AS max_attempts,
           round(extract(epoch FROM now() - min(created_at)))::int AS oldest_seconds
      FROM integration.outbox_jobs
     WHERE status <> 'SUCCESS' AND job_type <> :'excluded'
     GROUP BY 1, 2 ORDER BY 1, 2
  `, params);
  const run = db.query(`
    SELECT j.job_type, j.status, count(*)::int AS count
      FROM integration.outbox_jobs j
      JOIN orders.orders o ON j.aggregate_id::text = o.id::text
     WHERE starts_with(o.idempotency_key, :'run_prefix') AND j.job_type <> :'excluded'
     GROUP BY 1, 2 ORDER BY 1, 2
  `, params);
  return { excludedJobType: ORDER_PLACED_JOB_TYPE, globalNotSuccess: global, run };
}
