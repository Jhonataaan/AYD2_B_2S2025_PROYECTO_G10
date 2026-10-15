/**
 * Verificación de consistencia post-carga (contrato, sección 3: C1 a C12), por SQL.
 *
 * Cada chequeo termina en uno de cuatro resultados:
 *   OK              se ejercitó y se cumple;
 *   FALLA           se ejercitó y no se cumple (run-profile termina con código 1);
 *   NO EJERCITADO   no hubo casos (p. ej. obligación por aprobada con 0 aprobadas);
 *   NO VERIFICABLE  no se puede comprobar con lo disponible (se indica el motivo).
 *
 * Alcance: órdenes de la corrida = Idempotency-Key load-<runId>-... (checkouts de
 * k6 con load-<runId>-v... y calentamiento con load-<runId>-warmup-...); clientes
 * = correos del manifest. Cada consulta lleva una etiqueta /* verify:Cn *\/ para
 * las pruebas con base simulada.
 */
import { assertRunId } from '../fixtures/lib/plan.mjs';
import { runStockSnapshot } from '../fixtures/lib/cleanup-core.mjs';

export const RESULT = Object.freeze({
  OK: 'OK',
  FAIL: 'FALLA',
  NOT_EXERCISED: 'NO EJERCITADO',
  NOT_VERIFIABLE: 'NO VERIFICABLE',
});

const ORDER_PLACED = 'orders.order-placed.v1';
const ERP_SALE = 'erp.customer-sale-registration.v1';
const PAID_STATUSES = ['PAID', 'PENDING_FISCAL', 'CONFIRMED', 'PREPARING', 'IN_TRANSIT', 'DELIVERED'];
const APPROVED_CREDIT_STATUSES = ['PENDING_FISCAL', 'CONFIRMED', 'PREPARING', 'IN_TRANSIT', 'DELIVERED'];
const IDLE_IN_TRANSACTION_SECONDS = 10;

const check = (id, title, result, detail) => ({ id, title, result, detail });

/** Valor de una submétrica del export de k6 (formato handleSummary o plano). */
function k6Count(exported, name) {
  const metric = exported?.metrics?.[name];
  if (!metric) return 0;
  return (metric.values ?? metric).count ?? 0;
}

// Estado inicial de cada orden de k6 (PENDING_PAYMENT = tradicional, CREDIT_PENDING = crédito).
const K6_ORDERS = `
  k6 AS (
    SELECT o.id, o.status,
           (SELECT h.new_status FROM orders.order_status_history h
             WHERE h.order_id = o.id AND h.previous_status IS NULL
             ORDER BY h.created_at LIMIT 1) AS initial
      FROM orders.orders o
     WHERE starts_with(o.idempotency_key, :'k6_prefix')
  )`;

/* ---------- Evaluación pura de cada chequeo (se prueba sin base) ---------- */

export function evaluateC1(row, exported) {
  const title = 'Órdenes del run por modalidad = checkouts correctos de k6';
  if (!exported) return check('C1', title, RESULT.NOT_VERIFIABLE, 'No hay export de k6 (k6 no corrió o no escribió el resumen).');
  const k6 = {
    traditional: k6Count(exported, 'purchase_steps_ok{endpoint:checkout_payklik}'),
    credit: k6Count(exported, 'purchase_steps_ok{endpoint:checkout_credit}'),
  };
  if (row.total === 0 && k6.traditional + k6.credit === 0) return check('C1', title, RESULT.NOT_EXERCISED, 'Sin checkouts.');
  const detail = `BD: ${row.traditional} tradicionales y ${row.credit} de crédito; k6: ${k6.traditional} y ${k6.credit}.`;
  return check('C1', title, row.traditional === k6.traditional && row.credit === k6.credit ? RESULT.OK : RESULT.FAIL, detail);
}

export function evaluateC2(row) {
  const title = 'Ninguna orden con más de un pago APPROVED';
  if (row.with_approved === 0) return check('C2', title, RESULT.NOT_EXERCISED, 'Ninguna orden con pago APPROVED.');
  return check('C2', title, row.duplicated === 0 ? RESULT.OK : RESULT.FAIL, `${row.with_approved} órdenes con pago APPROVED; ${row.duplicated} con más de uno.`);
}

export function evaluateC3(row) {
  const title = 'Estado coherente con el pago; órdenes de crédito sin pagos PayKlik';
  if (row.paid === 0 && row.credit === 0) return check('C3', title, RESULT.NOT_EXERCISED, 'Sin órdenes pagadas ni de crédito.');
  const ok = row.paid_incoherent === 0 && row.credit_with_payments === 0;
  return check('C3', title, ok ? RESULT.OK : RESULT.FAIL,
    `${row.paid} pagadas (${row.paid_incoherent} en estado no coherente); ${row.credit} de crédito (${row.credit_with_payments} con pagos).`);
}

export function evaluateC4(snapshot) {
  const title = 'Stock: reservado ≤ físico, disponible ≥ 0 y reservado = ACTIVE + CONSUMED sin despacho';
  const rows = snapshot.filter((row) => row.physical !== null);
  if (rows.length === 0) return check('C4', title, RESULT.NOT_EXERCISED, 'Sin saldos de SKU del run.');
  const bad = rows.filter((row) => !row.coherent || row.available < 0);
  return check('C4', title, bad.length === 0 ? RESULT.OK : RESULT.FAIL,
    bad.length === 0 ? `${rows.length} saldos coherentes.` : `Incoherentes: ${bad.map((row) => `${row.code}@${row.location_id}`).join(', ')}.`);
}

/** Unidades vendidas: lo pedido por las órdenes = despachado (stock inicial − físico) + consumido sin despacho. */
export function evaluateC4b(snapshot, ordered, initialStock) {
  const title = 'Unidades de las órdenes = despachadas + consumidas sin despacho';
  const lines = [];
  let exercised = false;
  let ok = true;
  for (const [code, initial] of Object.entries(initialStock)) {
    const rows = snapshot.filter((row) => row.code === code && row.physical !== null);
    const units = ordered.find((row) => row.code === code)?.ordered ?? 0;
    if (rows.length === 0 && units === 0) continue;
    exercised = exercised || units > 0;
    const physical = rows.reduce((sum, row) => sum + row.physical, 0);
    const pending = rows.reduce((sum, row) => sum + row.consumed_pending_fulfillment, 0);
    const out = initial - physical + pending;
    if (out !== units) ok = false;
    lines.push(`${code}: pedidas ${units}, despachadas ${initial - physical}, sin despacho ${pending}`);
  }
  if (!exercised) return check('C4b', title, RESULT.NOT_EXERCISED, 'Ninguna orden del run.');
  return check('C4b', title, ok ? RESULT.OK : RESULT.FAIL, `${lines.join('; ')}.`);
}

export function evaluateC5(row) {
  const title = 'Sin órdenes ni pagos duplicados por Idempotency-Key';
  if (row.orders === 0) return check('C5', title, RESULT.NOT_EXERCISED, 'Sin órdenes del run.');
  const ok = row.duplicated_orders === 0 && row.duplicated_payments === 0;
  return check('C5', title, ok ? RESULT.OK : RESULT.FAIL,
    `${row.orders} órdenes; llaves repetidas en órdenes: ${row.duplicated_orders}; en pagos: ${row.duplicated_payments}.`);
}

export function evaluateC6(row) {
  const title = 'Sin reservas ACTIVE del run huérfanas pasado su TTL';
  if (row.reservations === 0) return check('C6', title, RESULT.NOT_EXERCISED, 'Sin reservas del run.');
  return check('C6', title, row.expired_active === 0 ? RESULT.OK : RESULT.FAIL,
    `${row.reservations} reservas; ACTIVE vencidas: ${row.expired_active}; ACTIVE vigentes (p. ej. créditos rechazados): ${row.active}.`);
}

export function evaluateC7(row) {
  const title = `Sin transacciones idle in transaction (> ${IDLE_IN_TRANSACTION_SECONDS} s)`;
  if (row.sessions > 0 && row.hidden === row.sessions) {
    return check('C7', title, RESULT.NOT_VERIFIABLE, 'El usuario SQL no ve el estado de las demás sesiones (pg_stat_activity).');
  }
  return check('C7', title, row.idle === 0 ? RESULT.OK : RESULT.FAIL,
    `${row.idle} sesiones idle in transaction${row.hidden ? `; ${row.hidden} sesiones sin estado visible` : ''}.`);
}

export function evaluateC8(row) {
  const title = 'Un job orders.order-placed.v1 por orden y sin DEAD_LETTER';
  if (row.orders === 0) return check('C8', title, RESULT.NOT_EXERCISED, 'Sin órdenes del run.');
  const ok = row.orders_without_exactly_one === 0 && row.dead_letter === 0;
  return check('C8', title, ok ? RESULT.OK : RESULT.FAIL,
    `${row.orders} órdenes; sin exactamente un order-placed: ${row.orders_without_exactly_one}; jobs del run en DEAD_LETTER: ${row.dead_letter}.`);
}

export function evaluateC9(row) {
  const title = 'Sin notificación duplicada por orden, canal y evento';
  if (row.notifications === 0) return check('C9', title, RESULT.NOT_EXERCISED, 'Sin notificaciones de órdenes del run.');
  return check('C9', title, row.duplicated === 0 ? RESULT.OK : RESULT.FAIL,
    `${row.notifications} notificaciones; grupos duplicados: ${row.duplicated}.`);
}

export function evaluateC10(row) {
  const title = 'Exactamente una solicitud por orden de crédito';
  if (row.credit === 0) return check('C10', title, RESULT.NOT_EXERCISED, 'Sin órdenes de crédito.');
  if (row.multiple > 0) return check('C10', title, RESULT.FAIL, `${row.multiple} órdenes con más de una solicitud.`);
  if (row.without > 0) {
    return check('C10', title, RESULT.NOT_VERIFIABLE,
      `${row.without} de ${row.credit} órdenes aún sin solicitud (el barrido no las alcanzó en la espera); ${row.exactly_one} con exactamente una.`);
  }
  return check('C10', title, RESULT.OK, `${row.credit} órdenes con exactamente una solicitud.`);
}

export function evaluateC11(row) {
  const results = [];
  results.push(row.approved === 0
    ? check('C11a', 'Una obligación por solicitud APPROVED', RESULT.NOT_EXERCISED, 'Ninguna solicitud APPROVED.')
    : check('C11a', 'Una obligación por solicitud APPROVED', row.approved_without_one === 0 ? RESULT.OK : RESULT.FAIL,
      `${row.approved} aprobadas; sin exactamente una obligación: ${row.approved_without_one}.`));
  results.push(row.rejected === 0
    ? check('C11b', 'Ninguna obligación por solicitud REJECTED', RESULT.NOT_EXERCISED, 'Ninguna solicitud REJECTED.')
    : check('C11b', 'Ninguna obligación por solicitud REJECTED', row.rejected_with_obligation === 0 ? RESULT.OK : RESULT.FAIL,
      `${row.rejected} rechazadas; con obligación: ${row.rejected_with_obligation}.`));
  const decided = row.approved + row.rejected;
  results.push(decided === 0
    ? check('C11c', 'Estado de la orden coherente con la decisión', RESULT.NOT_EXERCISED, 'Sin decisiones.')
    : check('C11c', 'Estado de la orden coherente con la decisión', row.approved_incoherent + row.rejected_incoherent === 0 ? RESULT.OK : RESULT.FAIL,
      `APPROVED fuera de PENDING_FISCAL o posterior: ${row.approved_incoherent}; REJECTED fuera de PENDING_PAYMENT: ${row.rejected_incoherent}.`));
  return results;
}

export function evaluateC12(row) {
  const results = [];
  if (row.decided === 0) {
    results.push(check('C12a', 'Decisión registrada con política y reglas', RESULT.NOT_EXERCISED, 'Sin decisiones.'));
    results.push(check('C12b', 'Venta al ERP bajo la clave ERP del dueño de la solicitud (ADR-028)', RESULT.NOT_EXERCISED, 'Sin decisiones.'));
  } else {
    results.push(check('C12a', 'Decisión registrada con política y reglas', row.without_policy === 0 ? RESULT.OK : RESULT.FAIL,
      `${row.decided} decisiones; sin policy_version o decision_checks: ${row.without_policy}.`));
    const comparable = row.decided - row.without_erp_job;
    results.push(comparable === 0
      ? check('C12b', 'Venta al ERP bajo la clave ERP del dueño de la solicitud (ADR-028)', RESULT.NOT_VERIFIABLE, 'Ninguna orden decidida tiene job de venta al ERP con el que comparar.')
      : check('C12b', 'Venta al ERP bajo la clave ERP del dueño de la solicitud (ADR-028)', row.id_mismatch === 0 ? RESULT.OK : RESULT.FAIL,
        row.id_mismatch === 0
          ? `${comparable} decisiones cuya venta al ERP está bajo la clave ERP de su dueño.`
          : `${row.id_mismatch} de ${comparable} ventas al ERP no están bajo la clave ERP que corresponde al identity.users.id `
            + 'de su solicitud (identity.customers.id, o users.id sin perfil): la decisión consultaría otro historial.'));
  }
  results.push(check('C12c', 'Historial consultado en el simulador ERP', RESULT.NOT_VERIFIABLE,
    'verify no consulta el simulador ERP (red interna); se comprueba de forma indirecta con C12b.'));
  return results;
}

/* ---------- Ejecución contra la base ---------- */

/**
 * @param {{query: Function}} db
 * @param {{runId: string, manifest: object, exported?: object|null}} input
 */
export function runVerify(db, { runId, manifest, exported = null }) {
  assertRunId(runId);
  const params = {
    run_id: runId,
    k6_prefix: `load-${runId}-v`,
    run_prefix: `load-${runId}-`,
    emails: (manifest?.created?.users ?? []).map((user) => user.email),
  };
  const one = (sql) => db.query(sql, params)[0] ?? {};
  const checks = [];

  checks.push(evaluateC1(one(`/* verify:C1 */ WITH ${K6_ORDERS}
    SELECT count(*)::int AS total,
           count(*) FILTER (WHERE initial = 'PENDING_PAYMENT')::int AS traditional,
           count(*) FILTER (WHERE initial = 'CREDIT_PENDING')::int AS credit
      FROM k6`), exported));

  checks.push(evaluateC2(one(`/* verify:C2 */
    SELECT count(*) FILTER (WHERE approved >= 1)::int AS with_approved,
           count(*) FILTER (WHERE approved > 1)::int AS duplicated
      FROM (SELECT p.order_id, count(*) FILTER (WHERE p.status = 'APPROVED') AS approved
              FROM payments.payments p JOIN orders.orders o ON o.id = p.order_id
             WHERE starts_with(o.idempotency_key, :'k6_prefix')
             GROUP BY p.order_id) x`)));

  checks.push(evaluateC3(one(`/* verify:C3 */ WITH ${K6_ORDERS}, paid AS (
      SELECT k6.* FROM k6 WHERE EXISTS (SELECT 1 FROM payments.payments p WHERE p.order_id = k6.id AND p.status = 'APPROVED')
    )
    SELECT (SELECT count(*) FROM paid)::int AS paid,
           (SELECT count(*) FROM paid WHERE status NOT IN (${PAID_STATUSES.map((s) => `'${s}'`).join(', ')}))::int AS paid_incoherent,
           (SELECT count(*) FROM k6 WHERE initial = 'CREDIT_PENDING')::int AS credit,
           (SELECT count(*) FROM k6 WHERE initial = 'CREDIT_PENDING'
               AND EXISTS (SELECT 1 FROM payments.payments p WHERE p.order_id = k6.id))::int AS credit_with_payments`)));

  const snapshot = runStockSnapshot(db, runId);
  checks.push(evaluateC4(snapshot));
  const ordered = db.query(`/* verify:C4b */
    SELECT s.code, coalesce(sum(oi.quantity), 0)::int AS ordered
      FROM catalog.skus s
      LEFT JOIN orders.order_items oi ON oi.sku_id = s.id
       AND oi.order_id IN (SELECT id FROM orders.orders WHERE starts_with(idempotency_key, :'run_prefix'))
     WHERE s.attributes->>'loadRunId' = :'run_id'
     GROUP BY s.code`, params);
  const initialStock = Object.fromEntries((manifest?.created?.stock ?? []).map((item) => [item.skuCode, item.quantity]));
  checks.push(evaluateC4b(snapshot, ordered, initialStock));

  checks.push(evaluateC5(one(`/* verify:C5 */
    SELECT (SELECT count(*) FROM orders.orders WHERE starts_with(idempotency_key, :'run_prefix'))::int AS orders,
           (SELECT count(*) FROM (SELECT idempotency_key FROM orders.orders
                                   WHERE starts_with(idempotency_key, :'run_prefix')
                                   GROUP BY 1 HAVING count(*) > 1) d)::int AS duplicated_orders,
           (SELECT count(*) FROM (SELECT p.idempotency_key FROM payments.payments p
                                    JOIN orders.orders o ON o.id = p.order_id
                                   WHERE starts_with(o.idempotency_key, :'run_prefix')
                                   GROUP BY 1 HAVING count(*) > 1) d)::int AS duplicated_payments`)));

  checks.push(evaluateC6(one(`/* verify:C6 */
    SELECT count(*)::int AS reservations,
           count(*) FILTER (WHERE r.status = 'ACTIVE')::int AS active,
           count(*) FILTER (WHERE r.status = 'ACTIVE' AND r.expires_at < now())::int AS expired_active
      FROM inventory.reservations r JOIN identity.users u ON u.id = r.customer_id
     WHERE u.email IN (SELECT jsonb_array_elements_text(:'emails'::jsonb))`)));

  checks.push(evaluateC7(one(`/* verify:C7 */
    SELECT count(*)::int AS sessions,
           count(*) FILTER (WHERE state IS NULL)::int AS hidden,
           count(*) FILTER (WHERE state = 'idle in transaction'
                              AND now() - state_change > interval '${IDLE_IN_TRANSACTION_SECONDS} seconds')::int AS idle
      FROM pg_stat_activity
     WHERE datname = current_database() AND pid <> pg_backend_pid() AND backend_type = 'client backend'`)));

  checks.push(evaluateC8(one(`/* verify:C8 */ WITH ro AS (
      SELECT id FROM orders.orders WHERE starts_with(idempotency_key, :'run_prefix')
    )
    SELECT (SELECT count(*) FROM ro)::int AS orders,
           (SELECT count(*) FROM ro WHERE (SELECT count(*) FROM integration.outbox_jobs j
                                            WHERE j.job_type = '${ORDER_PLACED}' AND j.aggregate_id::text = ro.id::text) <> 1)::int
             AS orders_without_exactly_one,
           (SELECT count(*) FROM integration.outbox_jobs j
             WHERE j.status = 'DEAD_LETTER' AND j.aggregate_id::text IN (SELECT id::text FROM ro))::int AS dead_letter`)));

  checks.push(evaluateC9(one(`/* verify:C9 */ WITH n AS (
      SELECT h.order_id, h.channel, h.event_type FROM notifications.notification_history h
       WHERE h.order_id IN (SELECT id FROM orders.orders WHERE starts_with(idempotency_key, :'run_prefix'))
    )
    SELECT (SELECT count(*) FROM n)::int AS notifications,
           (SELECT count(*) FROM (SELECT 1 FROM n GROUP BY order_id, channel, event_type HAVING count(*) > 1) d)::int AS duplicated`)));

  checks.push(evaluateC10(one(`/* verify:C10 */ WITH ${K6_ORDERS}, c AS (
      SELECT k6.id, (SELECT count(*) FROM credit.credit_applications a WHERE a.order_id = k6.id) AS apps
        FROM k6 WHERE initial = 'CREDIT_PENDING'
    )
    SELECT count(*)::int AS credit,
           count(*) FILTER (WHERE apps = 1)::int AS exactly_one,
           count(*) FILTER (WHERE apps > 1)::int AS multiple,
           count(*) FILTER (WHERE apps = 0)::int AS without
      FROM c`)));

  const decided = `
    d AS (
      SELECT a.id, a.status, a.order_id, a.customer_id, a.policy_version, a.decision_checks, o.status AS order_status,
             (SELECT count(*) FROM credit.credit_obligations ob WHERE ob.application_id = a.id) AS obligations
        FROM credit.credit_applications a JOIN orders.orders o ON o.id = a.order_id
       WHERE starts_with(o.idempotency_key, :'k6_prefix') AND a.decided_at IS NOT NULL
    )`;
  checks.push(...evaluateC11(one(`/* verify:C11 */ WITH ${decided}
    SELECT count(*) FILTER (WHERE status = 'APPROVED')::int AS approved,
           count(*) FILTER (WHERE status = 'APPROVED' AND obligations <> 1)::int AS approved_without_one,
           count(*) FILTER (WHERE status = 'REJECTED')::int AS rejected,
           count(*) FILTER (WHERE status = 'REJECTED' AND obligations > 0)::int AS rejected_with_obligation,
           count(*) FILTER (WHERE status = 'APPROVED'
                              AND order_status NOT IN (${APPROVED_CREDIT_STATUSES.map((s) => `'${s}'`).join(', ')}))::int AS approved_incoherent,
           count(*) FILTER (WHERE status = 'REJECTED' AND order_status <> 'PENDING_PAYMENT')::int AS rejected_incoherent
      FROM d`)));

  checks.push(...evaluateC12(one(`/* verify:C12 */ WITH ${decided}, e AS (
      -- ADR-028: la solicitud guarda users.id, y su clave ERP es el customers.id del perfil.
      SELECT d.id, coalesce((SELECT c.id::text FROM identity.customers c WHERE c.user_id = d.customer_id),
                            d.customer_id::text) AS app_customer,
             (SELECT j.payload->>'customerId' FROM integration.outbox_jobs j
               WHERE j.job_type = '${ERP_SALE}' AND j.aggregate_id::text = d.order_id::text LIMIT 1) AS erp_customer
        FROM d
    )
    SELECT (SELECT count(*) FROM d)::int AS decided,
           (SELECT count(*) FROM d WHERE policy_version IS NULL OR decision_checks IS NULL
                                    OR CASE WHEN jsonb_typeof(decision_checks) = 'array'
                                            THEN jsonb_array_length(decision_checks) = 0
                                            ELSE decision_checks = '{}'::jsonb END)::int AS without_policy,
           (SELECT count(*) FROM e WHERE erp_customer IS NULL)::int AS without_erp_job,
           (SELECT count(*) FROM e WHERE erp_customer IS NOT NULL AND erp_customer <> app_customer)::int AS id_mismatch`)));

  const failed = checks.filter((item) => item.result === RESULT.FAIL);
  return { checks, failed: failed.length, ok: failed.length === 0 };
}

export function verifyText(report) {
  const lines = ['Verificación de consistencia (C1 a C12):'];
  for (const item of report.checks) lines.push(`  ${item.id.padEnd(4)} ${item.result.padEnd(15)} ${item.title}. ${item.detail}`);
  lines.push(report.failed ? `  ${report.failed} chequeo(s) en FALLA.` : '  Sin FALLAS.');
  return lines.join('\n');
}
