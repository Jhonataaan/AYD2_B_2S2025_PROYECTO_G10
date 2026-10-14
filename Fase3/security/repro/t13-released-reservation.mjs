/**
 * T1.3 (variante, SGO3-14): el checkout acepta una reserva ya RELEASED del propio
 * cliente. La orden se crea apuntando a una reserva que ya no retiene stock y
 * consume() falla en silencio (checkout.service.ts:133-147, 356-362).
 * Con crédito (cliente calentado) y con PayKlik. Solo pila local sgo-diag.
 *
 * Uso: node Fase3/security/repro/t13-released-reservation.mjs
 */
import {
  assertLocalTarget, balance, brief, cleanupRun, createClient, db, fillCart, login, prepareRun, verdict,
} from './lib/repro.mjs';

const env = process.env;

async function main() {
  const baseUrl = assertLocalTarget(env);
  const call = createClient(baseUrl);
  const database = db(env);
  // u1 elegible para crédito; u2 para PayKlik.
  const run = prepareRun({ users: 2, creditUsers: 1, contentionStock: 2, env });
  const results = [];
  try {
    const password = env.LOAD_CLIENT_PASSWORD;
    const tokens = await Promise.all(run.emails.map((email) => login(call, email, password)));
    const { contention, location } = run;

    for (const [index, mode] of ['CREDIT_30_DAYS', 'PAYKLIK'].entries()) {
      const token = tokens[index];
      console.log(`\n=== Reserva RELEASED, ${mode} ===`);
      await fillCart(call, token, contention.skuId, 1);
      const reserve = await call('POST', '/reservations', { token, idempotencyKey: `sec-${run.runId}-${mode}-r`, body: {} });
      if (reserve.status >= 300) throw new Error(`No se pudo reservar: HTTP ${reserve.status} ${brief(reserve.body)}`);
      const release = await call('POST', `/reservations/${reserve.body.id}/release`, { token });
      const before = balance(database, contention.skuId, location);
      console.log(`reserva creada y liberada: HTTP ${release.status} (${release.body?.status}); saldo ${JSON.stringify(before)}`);

      const checkout = await call('POST', '/checkouts', {
        token, idempotencyKey: `sec-${run.runId}-${mode}-c`,
        body: {
          paymentMode: mode, channel: 'WEB', reservationId: reserve.body.id,
          delivery: { method: 'STORE_PICKUP', storeLocationId: location, recipientName: 'Cliente de prueba' },
        },
      });
      const after = balance(database, contention.skuId, location);
      const state = (await call('GET', `/reservations/${reserve.body.id}`, { token })).body?.status;
      console.log(`checkout con la reserva RELEASED: HTTP ${checkout.status}, orden ${checkout.body?.order?.status ?? brief(checkout.body)}, `
        + `apunta a esa reserva: ${checkout.body?.order?.reservationId === reserve.body.id}`);
      console.log(`reserva después: ${state}; saldo ${JSON.stringify(after)}`);

      const accepted = checkout.status < 300 && release.body?.status === 'RELEASED';
      results.push(verdict(`T1.3 RELEASED ${mode}`,
        accepted && after.reserved === before.reserved ? 'REPRODUCIDO' : accepted ? 'PARCIAL' : 'NO REPRODUCIDO',
        `checkout HTTP ${checkout.status} con una reserva RELEASED; reservado ${before.reserved}→${after.reserved}; reserva ${state}.`));
    }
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
