/**
 * H-20 (SGO3-14): un cuerpo JSON de más de 100 KB debería responder 413, pero el
 * filtro global ProblemDetailsFilter solo respeta el estado de las HttpException
 * y convierte el PayloadTooLargeError de body-parser en 500
 * (libs/platform/src/errors/problem-details.filter.ts:21-24).
 * Incluye el control: un JSON malformado responde 400. Solo pila local sgo-diag.
 *
 * Uso: node Fase3/security/repro/h20-payload-too-large.mjs
 */
import { randomUUID } from 'node:crypto';
import { assertLocalTarget, brief, cleanupRun, createClient, login, prepareRun, verdict } from './lib/repro.mjs';

const env = process.env;

async function main() {
  const baseUrl = assertLocalTarget(env);
  const call = createClient(baseUrl);
  const run = prepareRun({ users: 1, env });
  const results = [];
  try {
    const token = await login(call, run.emails[0], env.LOAD_CLIENT_PASSWORD);
    const big = await call('POST', '/checkouts', {
      token, idempotencyKey: randomUUID(),
      body: { channel: 'WEB', delivery: { method: 'HOME_DELIVERY', notes: 'x'.repeat(200_000) } },
    });
    console.log(`POST /checkouts con 200 KB: HTTP ${big.status} (${brief(big.body)})`);

    const malformed = await fetch(`${baseUrl}/checkouts`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', 'idempotency-key': randomUUID() },
      body: '{"channel": "WEB", "delivery": ',
      signal: AbortSignal.timeout(30000),
    });
    console.log(`POST /checkouts con JSON malformado (control): HTTP ${malformed.status}`);

    results.push(verdict('H-20',
      big.status >= 500 ? 'REPRODUCIDO' : big.status === 413 ? 'NO REPRODUCIDO' : 'PARCIAL',
      `cuerpo de 200 KB: HTTP ${big.status} (esperado 413); JSON malformado: HTTP ${malformed.status}.`));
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
