// Pruebas de los criterios exactos de limpieza (sin base de datos).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isRunUserEmail, runCriteria } from '../lib/cleanup-core.mjs';
import { buildPlan, normalizeOptions } from '../lib/plan.mjs';

test('runCriteria deriva prefijo, longitud y slugs exactos', () => {
  assert.deepEqual(runCriteria('abc123'), {
    run_id: 'abc123',
    user_prefix: 'load-abc123-u',
    user_email_len: 'load-abc123-u'.length + 5 + '@example.com'.length,
    slugs: ['load-abc123-throughput', 'load-abc123-contention', 'load-abc123-warmup'],
  });
  assert.throws(() => runCriteria('abc-123'), /run-id inválido/);
});

test('el criterio de clientes coincide con todos los correos que genera el plan', () => {
  const plan = buildPlan(normalizeOptions({ runId: 'abc123', users: '25', throughputIterations: '1' }));
  for (const email of plan.emails) assert.ok(isRunUserEmail(email, 'abc123'), email);
  // Sin clientes de crédito no hay SKU warmup; el criterio de limpieza los cubre todos.
  const slugs = runCriteria('abc123').slugs;
  for (const sku of plan.skus) assert.ok(slugs.includes(sku.slug), sku.slug);
  const credit = buildPlan(normalizeOptions({ runId: 'abc123', users: '25', throughputIterations: '1', creditUsers: '25' }));
  assert.deepEqual(credit.skus.map((sku) => sku.slug), slugs);
});

test('run-id parecidos no se mezclan (abc123 frente a abc1234)', () => {
  const a = buildPlan(normalizeOptions({ runId: 'abc123', users: '3', throughputIterations: '1' }));
  const b = buildPlan(normalizeOptions({ runId: 'abc1234', users: '3', throughputIterations: '1' }));
  for (const email of b.emails) assert.equal(isRunUserEmail(email, 'abc123'), false, email);
  for (const email of a.emails) assert.equal(isRunUserEmail(email, 'abc1234'), false, email);
  const slugsA = runCriteria('abc123').slugs;
  for (const sku of b.skus) assert.equal(slugsA.includes(sku.slug), false);
});

test('rechaza correos con forma parecida que no generó el harness', () => {
  for (const email of [
    'load-abc123-u00001@example.org',
    'load-abc123-u0001@example.com',
    'load-abc123-u000001@example.com',
    'load-abc123-uabcde@example.com',
    'load-abc123-x00001@example.com',
    'xload-abc123-u00001@example.com',
    'LOAD-ABC123-U00001@example.com',
    'load-abc123-u00001@example.com.mx',
  ]) {
    assert.equal(isRunUserEmail(email, 'abc123'), false, email);
  }
});
