// Pruebas de lib/stock-plan.mjs (plan de --dry-run, sin red ni base de datos).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateProfile } from '../k6/lib/config.js';
import { maxIterations, planRun, planText, vuSeconds } from '../lib/stock-plan.mjs';

const load01 = validateProfile({
  id: 'load-01', executor: 'constant-vus', vus: 25, duration: '10m', rampUp: '1m', creditRatio: 0,
  thinkTimeMs: 1000, users: 25, quantity: 1, stock: { throughputIterations: 3000, contentionStock: 10 },
});

test('LOAD-01 completo: VU·segundos con rampa y cota de iteraciones de la ruta tradicional', () => {
  assert.equal(vuSeconds(load01), 25 * 30 + 25 * 600); // rampa lineal 0→25 en 60 s + meseta
  assert.equal(maxIterations(load01), Math.ceil(15750 / 5)); // 5 pausas de 1 s por iteración
});

test('el plan de LOAD-01 alcanza el stock y no tiene avisos', () => {
  const plan = planRun(load01);
  assert.equal(plan.stock.throughput, 3600);
  assert.equal(plan.requiredThroughputUnits, 3150);
  assert.deepEqual(plan.warnings, []);
  assert.equal(plan.creditUsers, 0);
  assert.equal(plan.stock.warmup, 0);
  assert.match(planText(plan), /modo seco/);
});

test('un perfil de crédito calienta a todos los usuarios y cuenta la espera de decisiones', () => {
  const credit = validateProfile({ ...load01, id: 'load-02', creditRatio: 1 });
  const plan = planRun(credit);
  assert.equal(plan.creditUsers, 25);
  assert.equal(plan.warmupCheckoutsPerUser, 2);
  assert.equal(plan.stock.warmup, 60); // 25 × 2 × 1.2
  // La ruta de crédito tiene 3 pausas: más iteraciones que la tradicional con el mismo stock.
  assert.equal(plan.iterations.estimatedMax, Math.ceil(15750 / 3));
  assert.equal(plan.warnings.length, 1);
  assert.match(plan.warnings[0], /insuficiente/);
  assert.ok(plan.duration.creditDecisionWaitSeconds > 0);
});

test('modelos abiertos: la cota es la integral de la tasa', () => {
  const open = validateProfile({
    id: 'load-04', executor: 'ramping-arrival-rate', startRate: 0, timeUnit: '1m',
    stages: [{ duration: '2m', target: 60 }, { duration: '30m', target: 60 }],
    preAllocatedVUs: 10, maxVUs: 50, users: 50, quantity: 1, stock: { throughputIterations: 2000 },
  });
  assert.equal(maxIterations(open), 60 + 1800); // (0+60)/2 × 2 min + 60 × 30 min
  assert.match(planRun(open).notes.join(' '), /vida del access token/);
});

test('sin think time un modelo cerrado no se puede acotar y se avisa', () => {
  const noThink = validateProfile({ ...load01, thinkTimeMs: 0 });
  assert.equal(maxIterations(noThink), null);
  assert.match(planRun(noThink).warnings.join(' '), /think time/);
});
