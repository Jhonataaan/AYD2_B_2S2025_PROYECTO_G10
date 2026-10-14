/**
 * T1.4 (SGO3-14): la idempotencia del checkout busca solo por llave, sin filtrar
 * por cliente ni comparar el payload (checkout.service.ts:110-113, 343-347, 497-560).
 *
 *   - Llave de OTRO cliente: ¿devuelve su orden, su entrega y su solicitud de crédito?
 *   - Misma llave con otro payload: ¿409 o la orden original?
 * Los datos personales de la víctima son ficticios y se imprimen enmascarados.
 * Solo pila local sgo-diag (lib/repro.mjs).
 *
 * Uso: node Fase3/security/repro/t14-idempotency-key.mjs
 */
import {
  assertLocalTarget, brief, cleanupRun, createClient, fillCart, login, maskDelivery, prepareRun, verdict,
} from './lib/repro.mjs';

const env = process.env;

// Datos ficticios de la víctima: nunca se imprimen sin enmascarar.
const VICTIM_DELIVERY = {
  method: 'HOME_DELIVERY',
  recipientName: 'Ana Victima Prueba',
  phone: '55550123',
  addressLine: 'Calle Ficticia 1-23 Zona 1',
  city: 'Guatemala',
  department: 'Guatemala',
};

function userIdFromToken(token) {
  const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
  return payload.sub ?? payload.id;
}

async function main() {
  const baseUrl = assertLocalTarget(env);
  const call = createClient(baseUrl);
  // Ambos elegibles: la víctima necesita poder comprar a crédito.
  const run = prepareRun({ users: 2, creditUsers: 2, env });
  const results = [];
  try {
    const password = env.LOAD_CLIENT_PASSWORD;
    const [attacker, victim] = await Promise.all(run.emails.map((email) => login(call, email, password)));
    const victimId = userIdFromToken(victim);
    const { throughput, location } = run;
    const attackerBody = (paymentMode) => ({
      paymentMode, channel: 'WEB',
      delivery: { method: 'STORE_PICKUP', storeLocationId: location, recipientName: 'Atacante de prueba' },
    });

    // Crédito primero: la orden PayKlik sin pagar del otro caso vuelve inelegible
    // a la víctima (POLICY_CRITERIA_NOT_MET) en cuanto el ERP registra la venta.
    for (const mode of ['CREDIT_30_DAYS', 'PAYKLIK']) {
      console.log(`\n=== Llave ajena, ${mode} ===`);
      const victimKey = `sec-${run.runId}-victim-${mode.toLowerCase()}`;
      await fillCart(call, victim, throughput.skuId, 1);
      const original = await call('POST', '/checkouts', {
        token: victim, idempotencyKey: victimKey, body: { paymentMode: mode, channel: 'WEB', delivery: VICTIM_DELIVERY },
      });
      if (original.status >= 300) throw new Error(`El checkout de la víctima falló: HTTP ${original.status} ${brief(original.body)}`);
      const victimOrder = original.body.order.id;
      console.log(`víctima: HTTP ${original.status}, orden ${original.body.order.status}`);

      await fillCart(call, attacker, throughput.skuId, 1);
      const replay = await call('POST', '/checkouts', { token: attacker, idempotencyKey: victimKey, body: attackerBody('PAYKLIK') });
      const leakedOrder = replay.body?.order?.id === victimOrder;
      const leakedOwner = replay.body?.order?.customerId === victimId;
      const leakedDelivery = replay.body?.delivery?.recipientName === VICTIM_DELIVERY.recipientName;
      const application = replay.body?.creditApplication;
      console.log(`atacante con la llave de la víctima: HTTP ${replay.status}`);
      console.log(`  orden devuelta = orden de la víctima: ${leakedOrder}; customerId = id de la víctima: ${leakedOwner}`);
      console.log(`  entrega devuelta (enmascarada): ${JSON.stringify(maskDelivery(replay.body?.delivery))}`);
      console.log(`  solicitud de crédito devuelta: ${application ? `sí (estado ${application.status})` : 'no'}`);
      const cart = await call('GET', '/carts/current', { token: attacker });
      console.log(`  carrito del atacante sigue con ${cart.body?.items?.length ?? '?'} ítems (no se creó orden propia)`);

      const leaked = replay.status < 300 && leakedOrder && leakedDelivery;
      results.push(verdict(`T1.4 llave ajena ${mode}`,
        leaked && (mode === 'PAYKLIK' || application) ? 'REPRODUCIDO' : leaked ? 'PARCIAL' : 'NO REPRODUCIDO',
        `HTTP ${replay.status}; orden ajena ${leakedOrder}; entrega ajena ${leakedDelivery}; `
        + `solicitud de crédito ajena ${Boolean(application)}.`));
    }

    console.log('\n=== Misma llave, otro payload (el mismo cliente) ===');
    const key = `sec-${run.runId}-same-key`;
    await fillCart(call, victim, throughput.skuId, 1);
    const first = await call('POST', '/checkouts', {
      token: victim, idempotencyKey: key, body: { paymentMode: 'PAYKLIK', channel: 'WEB', delivery: VICTIM_DELIVERY },
    });
    await fillCart(call, victim, throughput.skuId, 2);
    const second = await call('POST', '/checkouts', {
      token: victim, idempotencyKey: key,
      body: { paymentMode: 'CREDIT_30_DAYS', channel: 'WEB', delivery: { method: 'STORE_PICKUP', storeLocationId: location } },
    });
    const sameOrder = second.body?.order?.id === first.body?.order?.id;
    console.log(`primero: HTTP ${first.status} (${first.body?.paymentMode}); segundo con otro modo, cantidad y entrega: HTTP ${second.status} `
      + `(${second.body?.paymentMode ?? brief(second.body)}), misma orden: ${sameOrder}`);
    results.push(verdict('T1.4 otro payload',
      second.status === 409 ? 'NO REPRODUCIDO' : sameOrder ? 'REPRODUCIDO' : 'PARCIAL',
      `la segunda petición con otro payload respondió HTTP ${second.status} y ${sameOrder ? 'devolvió la orden original' : 'no devolvió la orden original'}.`));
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
