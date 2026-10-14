/**
 * T2.4 (SGO3-14): un orderId con formato inválido en las rutas de crédito del
 * checkout, ¿responde 500? (checkout.controller.ts:77-99; checkout.service.ts:440,466).
 * Incluye controles: un UUID inexistente y la misma prueba en GET /orders/:id.
 * Solo pila local sgo-diag (lib/repro.mjs).
 *
 * Uso: node Fase3/security/repro/t24-invalid-order-id.mjs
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
    const cases = [
      ['GET', '/checkouts/orders/no-es-un-uuid/credit-application', true],
      ['POST', '/checkouts/orders/no-es-un-uuid/switch-to-payklik', true],
      ['GET', `/checkouts/orders/${'9'.repeat(300)}/credit-application`, true],
      ['GET', `/checkouts/orders/${randomUUID()}/credit-application`, false],
      ['GET', '/orders/no-es-un-uuid', false],
    ];
    const observed = [];
    for (const [method, route, target] of cases) {
      const res = await call(method, route, { token });
      observed.push({ method, route, target, status: res.status });
      console.log(`${method} ${route.length > 70 ? `${route.slice(0, 60)}…` : route}: HTTP ${res.status} (${brief(res.body)})`);
    }
    const errors = observed.filter((entry) => entry.target && entry.status >= 500);
    const targets = observed.filter((entry) => entry.target);
    results.push(verdict('T2.4',
      errors.length === targets.length ? 'REPRODUCIDO' : errors.length > 0 ? 'PARCIAL' : 'NO REPRODUCIDO',
      `${errors.length} de ${targets.length} rutas de crédito con orderId inválido responden 5xx `
      + `(${targets.map((entry) => entry.status).join(', ')}).`));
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
