// Pruebas de lib/run-data.js (módulo puro, sin k6).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkoutBody,
  eligibilityVerdict,
  emailForVu,
  LOAD_PAYMENT_TOKEN,
  paymentBody,
  RunDataError,
  runDataFromManifest,
  skuIdFromProduct,
} from '../lib/run-data.js';

const manifest = (overrides = {}) => ({
  runId: 'abc123',
  status: 'ready',
  parameters: { location: 'STORE-01', quantityPerIteration: 1 },
  created: {
    users: [
      { id: 'u1', email: 'load-abc123-u00001@example.com' },
      { id: 'u2', email: 'load-abc123-u00002@example.com' },
      { id: 'u3', email: 'load-abc123-u00003@example.com' },
    ],
    skus: [
      { role: 'throughput', skuId: 'sku-t', code: 'LOAD-ABC123-THROUGHPUT', slug: 'load-abc123-throughput' },
      { role: 'contention', skuId: 'sku-c', code: 'LOAD-ABC123-CONTENTION', slug: 'load-abc123-contention' },
    ],
  },
  ...overrides,
});

test('runDataFromManifest toma clientes, SKU de throughput y ubicación', () => {
  const run = runDataFromManifest(manifest(), { users: 2, quantity: 1 });
  assert.equal(run.runId, 'abc123');
  assert.deepEqual(run.emails, ['load-abc123-u00001@example.com', 'load-abc123-u00002@example.com']);
  assert.deepEqual(run.product, { slug: 'load-abc123-throughput', code: 'LOAD-ABC123-THROUGHPUT', skuId: 'sku-t' });
  assert.equal(run.location, 'STORE-01');
});

test('runDataFromManifest expone cuántos clientes calentó prepare', () => {
  assert.equal(runDataFromManifest(manifest(), { users: 2, quantity: 1 }).creditUsers, 0);
  const warmed = manifest({ created: { ...manifest().created, warmup: { creditUsers: 3, checkoutsPerUser: 2 } } });
  assert.equal(runDataFromManifest(warmed, { users: 3, quantity: 1 }).creditUsers, 3);
});

test('eligibilityVerdict mide solo si todos son ELIGIBLE y explica el resto', () => {
  assert.deepEqual(eligibilityVerdict([{ status: 'ELIGIBLE' }, { status: 'ELIGIBLE' }]),
    { ok: true, eligible: 2, total: 2, byStatus: { ELIGIBLE: 2 } });
  const verdict = eligibilityVerdict([
    { status: 'ELIGIBLE' },
    { status: 'INELIGIBLE', reasons: ['INSUFFICIENT_HISTORY'] },
    { status: 'HTTP_400', reasons: [] },
  ]);
  assert.equal(verdict.ok, false);
  assert.deepEqual(verdict.byStatus, { ELIGIBLE: 1, 'INELIGIBLE:INSUFFICIENT_HISTORY': 1, 'HTTP_400:sin_motivo': 1 });
  assert.equal(eligibilityVerdict([]).ok, false);
});

test('runDataFromManifest rechaza una corrida que no está lista', () => {
  assert.throws(() => runDataFromManifest(manifest({ status: 'failed' }), { users: 1, quantity: 1 }), /no está lista/);
});

test('runDataFromManifest exige un cliente por VU', () => {
  assert.throws(() => runDataFromManifest(manifest(), { users: 4, quantity: 1 }), /necesita 4/);
});

test('runDataFromManifest exige la misma cantidad por iteración que el stock preparado', () => {
  assert.throws(() => runDataFromManifest(manifest(), { users: 1, quantity: 2 }), RunDataError);
});

test('runDataFromManifest exige el SKU de throughput y la ubicación', () => {
  const sinThroughput = manifest();
  sinThroughput.created.skus = sinThroughput.created.skus.filter((sku) => sku.role !== 'throughput');
  assert.throws(() => runDataFromManifest(sinThroughput, { users: 1, quantity: 1 }), /throughput/);
  assert.throws(() => runDataFromManifest(manifest({ parameters: { quantityPerIteration: 1 } }), { users: 1, quantity: 1 }), /ubicación/);
});

test('emailForVu asigna un cliente distinto a cada VU y falla fuera de rango', () => {
  const emails = ['a@example.com', 'b@example.com'];
  assert.equal(emailForVu(emails, 1), 'a@example.com');
  assert.equal(emailForVu(emails, 2), 'b@example.com');
  assert.throws(() => emailForVu(emails, 0), RunDataError);
  assert.throws(() => emailForVu(emails, 3), RunDataError);
});

test('skuIdFromProduct busca el código activo y devuelve null si no está', () => {
  const product = { skus: [{ id: 'x', code: 'OTRO', active: true }, { id: 'y', code: 'LOAD-X', active: true }] };
  assert.equal(skuIdFromProduct(product, 'LOAD-X'), 'y');
  assert.equal(skuIdFromProduct({ skus: [{ id: 'y', code: 'LOAD-X', active: false }] }, 'LOAD-X'), null);
  assert.equal(skuIdFromProduct(null, 'LOAD-X'), null);
});

test('checkoutBody recoge en la tienda del stock y paymentBody usa un alias ficticio', () => {
  assert.deepEqual(checkoutBody('PAYKLIK', 'STORE-01'), {
    paymentMode: 'PAYKLIK',
    channel: 'WEB',
    delivery: { method: 'STORE_PICKUP', storeLocationId: 'STORE-01', recipientName: 'Cliente de carga' },
  });
  assert.deepEqual(paymentBody(), { method: 'CARD', paymentToken: LOAD_PAYMENT_TOKEN });
  // Mismo patrón que PAYMENT_TOKEN_PATTERN de la API: alias, nunca un PAN.
  assert.match(LOAD_PAYMENT_TOKEN, /^(?!\d{13,19}$)[A-Za-z0-9_-]{4,100}$/);
});
