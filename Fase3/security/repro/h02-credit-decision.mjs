/**
 * H-02 (SGO3-14): la decisión de crédito consultaba el ERP con users.id, pero el
 * historial ERP está bajo customers.id, así que todo cliente con perfil quedaba
 * REJECTED / INSUFFICIENT_HISTORY; y GET .../credit-application devolvía null a
 * su dueño (credit-decision.service.ts:62; checkout.service.ts:457-458).
 *
 * Con el worker detenido, dos clientes calentados (cumplen la política) compran
 * a crédito; a uno se le registran 3 incidencias (CREDIT_MAX_INCIDENT_COUNT=2).
 * Al reanudar el worker se espera: el primero APPROVED (con su obligación) y el
 * segundo REJECTED por incidencias. Además, GET de la solicitud: 200 con la
 * solicitud para su dueño y 403 para otro cliente. Solo pila local sgo-diag.
 *
 * Uso: node Fase3/security/repro/h02-credit-decision.mjs
 */
import { spawnSync } from 'node:child_process';
import {
  assertLocalTarget, brief, cleanupRun, createClient, db, fillCart, login, prepareRun, verdict,
} from './lib/repro.mjs';

const env = process.env;
const WORKER = 'sgo-diag-worker-1';
const DECISION_TIMEOUT_MS = 240_000;

function docker(action) {
  const result = spawnSync('docker', [action, WORKER], { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`docker ${action} ${WORKER} falló: ${result.stderr.trim()}`);
}

async function main() {
  const baseUrl = assertLocalTarget(env);
  const call = createClient(baseUrl);
  const database = db(env);
  // u1 y u2 calentados (cumplen la política); u3 es otro cliente.
  const run = prepareRun({ users: 3, creditUsers: 2, env });
  const results = [];
  let workerStopped = false;
  try {
    const [approved, rejected, other] = await Promise.all(
      run.emails.map((email) => login(call, email, env.LOAD_CLIENT_PASSWORD)),
    );
    const { throughput, location } = run;

    docker('stop');
    workerStopped = true;
    const orders = [];
    for (const [name, token] of [['cumple', approved], ['con incidencias', rejected]]) {
      await fillCart(call, token, throughput.skuId, 1);
      const res = await call('POST', '/checkouts', {
        token, idempotencyKey: `sec-${run.runId}-${orders.length}`,
        body: { paymentMode: 'CREDIT_30_DAYS', channel: 'WEB', delivery: { method: 'STORE_PICKUP', storeLocationId: location } },
      });
      if (res.status >= 300) throw new Error(`Checkout de crédito (${name}) respondió HTTP ${res.status}: ${brief(res.body)}`);
      orders.push(res.body.order.id);
      console.log(`checkout de crédito (${name}): HTTP ${res.status}, orden ${res.body.order.status}`);
    }
    const [{ user_id: rejectedUser }] = database.query(
      `SELECT "customer_id"::text AS user_id FROM orders.orders WHERE id = :'order_id'::uuid`, { order_id: orders[1] },
    );
    for (let i = 1; i <= 3; i += 1) {
      database.exec(`
        INSERT INTO support.incidents ("incident_number", "order_id", "customer_id", "type", "reason")
        VALUES (:'number', :'order_id'::uuid, :'user_id'::uuid, 'DAMAGED', 'Incidencia de prueba SGO3-14');
      `, { number: `INC-${run.runId}-${i}`, order_id: orders[1], user_id: rejectedUser });
    }
    console.log('3 incidencias registradas para el segundo cliente; se reanuda el worker');
    docker('start');
    workerStopped = false;

    const started = Date.now();
    let rows = [];
    for (;;) {
      rows = database.query(`
        SELECT a.order_id::text AS order_id, a.status, a.public_reason_codes AS reasons,
               (SELECT count(*)::int FROM credit.credit_obligations o WHERE o.application_id = a.id) AS obligations,
               (SELECT x->>'passed' FROM jsonb_array_elements(coalesce(a.decision_checks, '[]'::jsonb)) x
                 WHERE x->>'rule' = 'INCIDENTS_WITHIN_LIMIT') AS incidents_ok,
               a.customer_id::text = o.customer_id::text AS same_user_id
          FROM credit.credit_applications a JOIN orders.orders o ON o.id = a.order_id
         WHERE a.order_id::text IN (SELECT jsonb_array_elements_text(:'order_ids'::jsonb))
      `, { order_ids: JSON.stringify(orders) });
      if (rows.length === 2 && rows.every((row) => row.status !== 'PENDING_EVALUATION')) break;
      if (Date.now() - started > DECISION_TIMEOUT_MS) break;
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
    const seconds = Math.round((Date.now() - started) / 1000);
    const byOrder = Object.fromEntries(rows.map((row) => [row.order_id, row]));
    const first = byOrder[orders[0]];
    const second = byOrder[orders[1]];
    console.log(`decisiones tras ${seconds} s:`);
    console.log(`  cumple: ${first?.status} ${JSON.stringify(first?.reasons)}, obligaciones ${first?.obligations}, incidencias OK ${first?.incidents_ok}`);
    console.log(`  con incidencias: ${second?.status} ${JSON.stringify(second?.reasons)}, obligaciones ${second?.obligations}, incidencias OK ${second?.incidents_ok}`);

    const owner = await call('GET', `/checkouts/orders/${orders[0]}/credit-application`, { token: approved });
    const stranger = await call('GET', `/checkouts/orders/${orders[0]}/credit-application`, { token: other });
    console.log(`GET de la solicitud por su dueño: HTTP ${owner.status}, ${owner.body ? `estado ${owner.body.status}` : 'cuerpo vacío (null)'}`);
    console.log(`GET de la solicitud por otro cliente: HTTP ${stranger.status}`);

    results.push(verdict('H-02 decisión',
      first?.status === 'APPROVED' ? 'NO REPRODUCIDO' : 'REPRODUCIDO',
      `el cliente que cumple la política quedó ${first?.status} (${JSON.stringify(first?.reasons)}), obligaciones ${first?.obligations}.`));
    results.push(verdict('H-02 control',
      second?.status === 'REJECTED' && second?.incidents_ok === 'false' ? 'OK' : 'REVISAR',
      `el cliente con 3 incidencias quedó ${second?.status} (${JSON.stringify(second?.reasons)}), regla de incidencias superada: ${second?.incidents_ok}.`));
    results.push(verdict('H-02 GET',
      owner.status === 200 && owner.body?.orderId === orders[0] && stranger.status === 403 ? 'NO REPRODUCIDO' : 'REPRODUCIDO',
      `dueño HTTP ${owner.status} ${owner.body ? 'con la solicitud' : 'sin solicitud (null)'}; otro cliente HTTP ${stranger.status}.`));
  } finally {
    if (workerStopped) docker('start');
    cleanupRun(run.runId, env);
  }
  console.log('\nResumen:');
  for (const result of results) console.log(`  ${result.id}: ${result.outcome}`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
