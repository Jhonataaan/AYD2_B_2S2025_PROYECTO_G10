/**
 * H-07 (SGO3-14): carrera de idempotencia en createPayment. Con dos POST
 * simultáneos con la misma Idempotency-Key, la búsqueda por llave del segundo
 * puede leer antes de que el primero confirme y responder 409 en vez del mismo
 * resultado (payments.service.ts:100-111, 142-144).
 *
 * Crea N órdenes PayKlik y, por cada una, envía un par de pagos concurrentes con
 * la misma llave. Cuenta cuántos pares reciben un 409 y comprueba por SQL que no
 * haya doble cobro (un pago y un intento de cobro por orden). Solo pila local
 * sgo-diag (lib/repro.mjs).
 *
 * Uso: node Fase3/security/repro/h07-payment-race.mjs [--pairs 200]  (o REPRO_PAIRS)
 */
import { assertLocalTarget, brief, cleanupRun, createClient, db, fillCart, login, prepareRun, verdict } from './lib/repro.mjs';

const env = process.env;
const USERS = 10;

function pairsArg() {
  const index = process.argv.indexOf('--pairs');
  const value = index === -1 ? Number(env.REPRO_PAIRS ?? 200) : Number(process.argv[index + 1]);
  if (!Number.isInteger(value) || value < 1 || value > 1000) throw new Error('--pairs debe ser un entero entre 1 y 1000.');
  return value;
}

async function main() {
  const pairs = pairsArg();
  const baseUrl = assertLocalTarget(env);
  const call = createClient(baseUrl);
  const database = db(env);
  const run = prepareRun({ users: USERS, throughputIterations: pairs, env });
  const results = [];
  try {
    const tokens = await Promise.all(run.emails.map((email) => login(call, email, env.LOAD_CLIENT_PASSWORD)));
    const { throughput, location } = run;

    console.log(`creando ${pairs} órdenes PayKlik con ${USERS} clientes…`);
    const orders = [];
    for (let i = 0; i < pairs; i += 1) {
      const token = tokens[i % USERS];
      await fillCart(call, token, throughput.skuId, 1);
      const res = await call('POST', '/checkouts', {
        token, idempotencyKey: `sec-${run.runId}-o${i}`,
        body: { paymentMode: 'PAYKLIK', channel: 'WEB', delivery: { method: 'STORE_PICKUP', storeLocationId: location, recipientName: 'Cliente de prueba' } },
      });
      if (res.status >= 300) throw new Error(`Checkout ${i} respondió HTTP ${res.status}: ${brief(res.body)}`);
      orders.push({ id: res.body.order.id, token });
    }

    console.log(`enviando ${pairs} pares de pagos concurrentes con la misma llave…`);
    const tally = { bothOk: 0, conflict: 0, other: 0 };
    const otherStatuses = {};
    for (const [i, order] of orders.entries()) {
      const send = () => call('POST', `/orders/${order.id}/payments`, {
        token: order.token, idempotencyKey: `sec-${run.runId}-p${i}`, body: { method: 'CARD', paymentToken: 'tok_load_visa' },
      });
      const [a, b] = await Promise.all([send(), send()]);
      if (a.status < 300 && b.status < 300 && a.body?.id === b.body?.id) tally.bothOk += 1;
      else if (a.status === 409 || b.status === 409) tally.conflict += 1;
      else {
        tally.other += 1;
        const key = `${a.status}/${b.status}`;
        otherStatuses[key] = (otherStatuses[key] ?? 0) + 1;
      }
    }

    const [charges] = database.query(`
      SELECT count(*)::int AS orders,
             count(*) FILTER (WHERE p.payments > 1)::int AS orders_with_two_payments,
             count(*) FILTER (WHERE p.approved > 1)::int AS orders_with_two_approved,
             count(*) FILTER (WHERE p.charge_attempts > 1)::int AS orders_with_two_charges
        FROM (
          SELECT o.id,
                 (SELECT count(*) FROM payments.payments x WHERE x.order_id = o.id) AS payments,
                 (SELECT count(*) FROM payments.payments x WHERE x.order_id = o.id AND x.status = 'APPROVED') AS approved,
                 (SELECT count(*) FROM payments.payment_attempts a JOIN payments.payments x ON x.id = a.payment_id
                   WHERE x.order_id = o.id AND a.kind = 'CHARGE') AS charge_attempts
            FROM orders.orders o
           WHERE o.id::text IN (SELECT jsonb_array_elements_text(:'order_ids'::jsonb))
        ) p
    `, { order_ids: JSON.stringify(orders.map((order) => order.id)) });

    const rate = ((tally.conflict / pairs) * 100).toFixed(1);
    console.log(`pares con la misma respuesta: ${tally.bothOk}; con un 409: ${tally.conflict} (${rate} %); otros: ${tally.other} ${JSON.stringify(otherStatuses)}`);
    console.log(`doble cobro (SQL): ${JSON.stringify(charges)}`);
    const doubleCharge = charges.orders_with_two_payments + charges.orders_with_two_approved + charges.orders_with_two_charges;
    results.push(verdict('H-07 carrera',
      tally.conflict > 0 ? 'REPRODUCIDO' : 'NO REPRODUCIDO',
      `${tally.conflict} de ${pairs} pares con 409 (${rate} %); ${tally.other} con otra respuesta; doble cobro: ${doubleCharge === 0 ? 'ninguno' : `${doubleCharge} órdenes afectadas`}.`));
    if (doubleCharge > 0) results.push(verdict('H-07 doble cobro', 'REPRODUCIDO', JSON.stringify(charges)));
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
