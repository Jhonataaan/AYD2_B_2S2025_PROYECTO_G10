// Pruebas de lib/stock-plan.mjs (plan de --dry-run, sin red ni base de datos).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateProfile } from '../k6/lib/config.js';
import { decisionTimeline, maxIterations, planRun, planText, vuSeconds } from '../lib/stock-plan.mjs';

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
  // Avisa del stock y de que el barrido (25 por minuto) no decide a tiempo.
  assert.equal(plan.warnings.length, 2);
  assert.match(plan.warnings[0], /insuficiente/);
  assert.match(plan.warnings[1], /LOAD_DECISION_WAIT_MAX_S/);
  assert.equal(plan.duration.creditDecisionWaitSeconds, 900); // el tope
});

test('decisionTimeline: 25 decisiones por minuto con 180 s de desfase', () => {
  assert.deepEqual(decisionTimeline(0, 600), { creditOrders: 0, sweepSeconds: 0, waitAfterK6Seconds: 0 });
  // Pocas órdenes: el barrido sigue el ritmo; quedan 180 s tras k6.
  assert.deepEqual(decisionTimeline(100, 600), { creditOrders: 100, sweepSeconds: 240, waitAfterK6Seconds: 180 });
  // Muchas: 5250 / 25 = 210 min de barrido.
  assert.equal(decisionTimeline(5250, 660).waitAfterK6Seconds, 180 + 12600 - 660);
});

test('un perfil de crédito acotado al barrido no avisa por la espera', () => {
  const bounded = validateProfile({
    id: 'load-x', executor: 'constant-arrival-rate', rate: 20, timeUnit: '1m', duration: '10m',
    preAllocatedVUs: 5, maxVUs: 10, users: 10, quantity: 1, creditRatio: 1, stock: { throughputIterations: 200 },
  });
  const plan = planRun(bounded);
  assert.equal(plan.decisions.creditOrders, 200);
  assert.ok(plan.warnings.every((warning) => !/LOAD_DECISION_WAIT_MAX_S/.test(warning)), plan.warnings.join(' | '));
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
