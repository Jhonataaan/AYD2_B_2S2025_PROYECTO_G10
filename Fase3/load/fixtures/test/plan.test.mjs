// Pruebas del plan de fixtures (funciones puras).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assertRunId, buildPlan, makeRunId, normalizeOptions, PlanError, throughputStock } from '../lib/plan.mjs';

test('makeRunId genera un run-id válido y distinto en cada llamada', () => {
  const first = makeRunId(new Date('2026-10-11T19:30:00Z'));
  assert.match(first, /^20261011193000[0-9a-f]{4}$/);
  assert.doesNotThrow(() => assertRunId(first));
  assert.notEqual(makeRunId(), makeRunId());
});

test('assertRunId rechaza guiones, mayúsculas, longitudes fuera de rango y caracteres SQL', () => {
  for (const value of ['abc', 'abc-def', 'ABCDEF12', 'a'.repeat(25), "abc'def", 'abc%def', '', undefined]) {
    assert.throws(() => assertRunId(value), PlanError, String(value));
  }
});

test('stock de throughput = iteraciones × cantidad × 1.2, hacia arriba', () => {
  assert.equal(throughputStock(500, 1), 600);
  assert.equal(throughputStock(7, 3), 26);
  assert.equal(throughputStock(1, 1), 2);
});

test('normalizeOptions aplica valores por defecto y calcula el stock', () => {
  const params = normalizeOptions({ runId: 'abc123', users: '25', throughputIterations: '500' });
  assert.deepEqual(params, {
    runId: 'abc123',
    users: 25,
    throughputIterations: 500,
    quantityPerIteration: 1,
    throughputStock: 600,
    contentionStock: 10,
    creditUsers: 0,
    creditWarmup: 2,
    warmupStock: 0,
    price: '100.00',
    location: 'STORE-01',
    categorySlug: 'tecnologia',
  });
});

test('con clientes de crédito se agrega el SKU warmup dimensionado para el calentamiento', () => {
  const params = normalizeOptions({ runId: 'abc123', users: '25', throughputIterations: '500', creditUsers: '10', creditWarmup: '2' });
  assert.equal(params.warmupStock, 24); // 10 × 2 × 1 × 1.2
  const plan = buildPlan(params);
  assert.deepEqual(plan.skus.map((sku) => [sku.role, sku.code, sku.stock]), [
    ['throughput', 'LOAD-ABC123-THROUGHPUT', 600],
    ['contention', 'LOAD-ABC123-CONTENTION', 10],
    ['warmup', 'LOAD-ABC123-WARMUP', 24],
  ]);
  assert.deepEqual(plan.creditEmails, plan.emails.slice(0, 10));
  assert.throws(() => normalizeOptions({ runId: 'abc123', users: '5', throughputIterations: '1', creditUsers: '6' }), /--credit-users/);
  assert.throws(() => normalizeOptions({ runId: 'abc123', users: '5', throughputIterations: '1', creditWarmup: '11' }), /--credit-warmup/);
});

test('normalizeOptions rechaza entradas inválidas', () => {
  const base = { runId: 'abc123', users: '25', throughputIterations: '500' };
  assert.throws(() => normalizeOptions({ ...base, users: undefined }), /--users/);
  assert.throws(() => normalizeOptions({ ...base, users: '0' }), /--users/);
  assert.throws(() => normalizeOptions({ ...base, users: '5001' }), /--users/);
  assert.throws(() => normalizeOptions({ ...base, throughputIterations: '1.5' }), /--throughput-iterations/);
  assert.throws(() => normalizeOptions({ ...base, price: '-1' }), /--price/);
  assert.throws(() => normalizeOptions({ ...base, price: '50000.00' }), /límite de elegibilidad/);
  assert.throws(() => normalizeOptions({ ...base, price: '30000', quantityPerIteration: '2' }), /límite de elegibilidad/);
  assert.throws(() => normalizeOptions({ ...base, location: "STORE-01'" }), /--location/);
  assert.throws(() => normalizeOptions({ ...base, categorySlug: 'Tecnología' }), /--category/);
});

test('buildPlan deriva identificadores exactos del run-id', () => {
  let counter = 0;
  const uuid = () => `00000000-0000-4000-8000-${String(++counter).padStart(12, '0')}`;
  const plan = buildPlan(normalizeOptions({ runId: 'abc123', users: '3', throughputIterations: '10', contentionStock: '5' }), { uuid });
  assert.equal(plan.tag, 'load-abc123');
  assert.deepEqual(plan.emails, [
    'load-abc123-u00001@example.com',
    'load-abc123-u00002@example.com',
    'load-abc123-u00003@example.com',
  ]);
  assert.deepEqual(plan.skus.map((sku) => [sku.role, sku.code, sku.slug, sku.stock, sku.stockKey]), [
    ['throughput', 'LOAD-ABC123-THROUGHPUT', 'load-abc123-throughput', 12, 'load-abc123-stock-throughput'],
    ['contention', 'LOAD-ABC123-CONTENTION', 'load-abc123-contention', 5, 'load-abc123-stock-contention'],
  ]);
  // Las llaves de stock cumplen el formato de X-Correlation-Id e Idempotency-Key de la API.
  for (const sku of plan.skus) assert.match(sku.stockKey, /^[a-zA-Z0-9._:-]{8,128}$/);
  assert.equal(new Set(plan.skus.flatMap((sku) => [sku.productId, sku.skuId])).size, 4);
});
