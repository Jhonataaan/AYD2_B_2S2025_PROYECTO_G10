/**
 * H-21 (SGO3-14), prueba sustitutiva de los E2E de compra: reproduce en sgo-diag
 * la siembra de Fase2/E2E/tests/fixtures-setup.js con clientes propios del run:
 *   - moroso: 4 ventas (hace 10, 8, 5 y 40 días) y 3 pagadas; la impaga ya venció.
 *   - elegible: 4 ventas (hace 25, 20, 15 y 10 días), todas pagadas.
 * Con el cálculo de mora por vencimiento se espera: moroso INELIGIBLE /
 * POLICY_CRITERIA_NOT_MET (como E2E-03) y elegible ELIGIBLE (como E2E-01).
 * Solo pila local sgo-diag; las filas del ERP quedan etiquetadas con el run-id.
 *
 * Uso: node Fase3/security/repro/h21-moroso-fixture.mjs
 */
import { assertLocalTarget, brief, cleanupRun, createClient, db, fillCart, login, prepareRun, verdict } from './lib/repro.mjs';

const env = process.env;

function seed(database, runId, customerId, label, sales) {
  for (const [index, { days, paid }] of sales.entries()) {
    const orderId = `ord-${runId}-${label}-${index + 1}`;
    database.exec(`
      INSERT INTO erp_simulator.customer_sales (order_id, customer_id, idempotency_key, amount_minor, currency, occurred_at)
      VALUES (:'order_id', :'customer_id', :'sale_key', 50000, 'GTQ', now() - make_interval(days => :'days'::int))
      ON CONFLICT (order_id) DO UPDATE SET occurred_at = EXCLUDED.occurred_at;
    `, { order_id: orderId, customer_id: customerId, sale_key: `idem-${orderId}`, days });
    if (paid) {
      database.exec(`
        INSERT INTO erp_simulator.customer_payments (order_id, customer_id, idempotency_key, paid_at)
        VALUES (:'order_id', :'customer_id', :'pay_key', now() - make_interval(days => :'days'::int))
        ON CONFLICT (order_id) DO NOTHING;
      `, { order_id: orderId, customer_id: customerId, pay_key: `pay-${orderId}`, days: days - 1 });
    }
  }
}

async function main() {
  const baseUrl = assertLocalTarget(env);
  const call = createClient(baseUrl);
  const database = db(env);
  const run = prepareRun({ users: 2, env });
  const results = [];
  try {
    const profiles = database.query(`
      SELECT u.email, c.id::text AS customer_id
        FROM identity.users u JOIN identity.customers c ON c.user_id = u.id
       WHERE u.email IN (SELECT jsonb_array_elements_text(:'emails'::jsonb))
    `, { emails: JSON.stringify(run.emails) });
    const customerOf = Object.fromEntries(profiles.map((row) => [row.email, row.customer_id]));
    const [morosoEmail, eligibleEmail] = run.emails;
    // Igual que el fixture: la venta impaga del moroso es la de hace 40 días.
    seed(database, run.runId, customerOf[morosoEmail], 'mor', [
      { days: 10, paid: true }, { days: 8, paid: true }, { days: 5, paid: true }, { days: 40, paid: false },
    ]);
    seed(database, run.runId, customerOf[eligibleEmail], 'ok', [
      { days: 25, paid: true }, { days: 20, paid: true }, { days: 15, paid: true }, { days: 10, paid: true },
    ]);

    const outcome = {};
    for (const [label, email] of [['moroso', morosoEmail], ['elegible', eligibleEmail]]) {
      const token = await login(call, email, env.LOAD_CLIENT_PASSWORD);
      await fillCart(call, token, run.throughput.skuId, 1);
      const res = await call('GET', '/checkouts/credit-eligibility', { token });
      await call('DELETE', '/carts/current', { token });
      outcome[label] = res.status === 200 ? `${res.body.status} ${JSON.stringify(res.body.publicReasonCodes)}` : `HTTP ${res.status} ${brief(res.body)}`;
      console.log(`${label}: ${outcome[label]}`);
    }
    results.push(verdict('H-21 moroso (como E2E-03)',
      outcome.moroso === 'INELIGIBLE ["POLICY_CRITERIA_NOT_MET"]' ? 'OK' : 'CAMBIÓ', outcome.moroso));
    results.push(verdict('H-21 elegible (como E2E-01)',
      outcome.elegible.startsWith('ELIGIBLE') ? 'OK' : 'CAMBIÓ', outcome.elegible));
  } finally {
    cleanupRun(run.runId, env);
  }
  console.log('\nResumen:');
  for (const result of results) console.log(`  ${result.id}: ${result.outcome}`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
