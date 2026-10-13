// Pruebas de lib/decisions.mjs y lib/runtime-config.mjs (sin base ni Docker).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDecisionReport, k6CheckoutPrefix, waitDecisions } from '../lib/decisions.mjs';
import { allowedOnly, readRuntimeConfig } from '../lib/runtime-config.mjs';

test('k6CheckoutPrefix toma solo los checkouts de k6 de la corrida (no el calentamiento)', () => {
  const prefix = k6CheckoutPrefix('abc123');
  assert.equal(prefix, 'load-abc123-v');
  assert.ok('load-abc123-v1-i0-checkout'.startsWith(prefix));
  assert.ok(!'load-abc123-warmup-u00001-c1'.startsWith(prefix));
  assert.ok(!'load-abc1234-v1-i0-checkout'.startsWith(prefix));
});

test('buildDecisionReport separa decididas y sin decidir y marca truncado', () => {
  const report = buildDecisionReport(
    { total: 10, pending: 3, waitedSeconds: 900, timedOut: true, interrupted: false },
    {
      distribution: [
        { application_status: 'REJECTED', order_status: 'PENDING_PAYMENT', reasons: '["INSUFFICIENT_HISTORY"]', count: 6 },
        { application_status: 'APPROVED', order_status: 'CONFIRMED', reasons: '[]', count: 1 },
        { application_status: 'SIN_SOLICITUD', order_status: 'CREDIT_PENDING', reasons: '[]', count: 3 },
      ],
      timings: { decided: 7, ota_p50: 150.04, ota_p95: 300.2, ota_max: 320, atd_p50: 0.61, atd_p95: 1.2, atd_max: 1.5 },
    },
  );
  assert.equal(report.creditOrders, 10);
  assert.equal(report.decided, 7);
  assert.equal(report.undecided, 3);
  assert.equal(report.truncated, true);
  assert.equal(report.timedOut, true);
  assert.deepEqual(report.byDecision, { REJECTED: 6, APPROVED: 1, SIN_SOLICITUD: 3 });
  assert.deepEqual(report.byReason, { 'REJECTED ["INSUFFICIENT_HISTORY"]': 6, 'APPROVED []': 1 });
  assert.deepEqual(report.byOrderStatus, { PENDING_PAYMENT: 6, CONFIRMED: 1, CREDIT_PENDING: 3 });
  assert.deepEqual(report.orderToApplicationSeconds, { p50: 150, p95: 300.2, max: 320 });
  assert.deepEqual(report.applicationToDecisionSeconds, { p50: 0.6, p95: 1.2, max: 1.5 });
});

test('buildDecisionReport sin decisiones pendientes no está truncado', () => {
  const report = buildDecisionReport({ total: 2, pending: 0, waitedSeconds: 200 }, { distribution: [], timings: { decided: 2 } });
  assert.equal(report.truncated, false);
  assert.equal(report.undecided, 0);
});

function fakeDb(sequence) {
  let calls = 0;
  return { query: () => [sequence[Math.min(calls++, sequence.length - 1)]] };
}

test('waitDecisions termina cuando no quedan pendientes', async () => {
  const db = fakeDb([{ total: 4, pending: 4 }, { total: 4, pending: 1 }, { total: 4, pending: 0 }]);
  const result = await waitDecisions(db, 'abc123', { maxSeconds: 30, pollSeconds: 0.01 });
  assert.equal(result.pending, 0);
  assert.equal(result.timedOut, false);
});

test('waitDecisions respeta el tope y la interrupción', async () => {
  const stuck = fakeDb([{ total: 4, pending: 4 }]);
  const timed = await waitDecisions(stuck, 'abc123', { maxSeconds: 0.05, pollSeconds: 0.01 });
  assert.equal(timed.timedOut, true);
  assert.equal(timed.pending, 4);
  const interrupted = await waitDecisions(fakeDb([{ total: 4, pending: 4 }]), 'abc123', { maxSeconds: 30, pollSeconds: 0.01, shouldStop: () => true });
  assert.equal(interrupted.interrupted, true);
});

test('waitDecisions sin órdenes de crédito no espera', async () => {
  const result = await waitDecisions(fakeDb([{ total: 0, pending: 0 }]), 'abc123', { maxSeconds: 30 });
  assert.deepEqual(result, { total: 0, pending: 0, waitedSeconds: 0, timedOut: false, interrupted: false });
});

test('la configuración efectiva solo admite la lista blanca', () => {
  assert.deepEqual(allowedOnly({
    CREDIT_MIN_ORDER_COUNT: '2', ERP_EXPORT_INTERVAL_MS: '180000', JWT_ACCESS_TTL_SECONDS: '900',
    JWT_SECRET: 'x', DB_PASSWORD: 'y', PAYKLIK_API_KEY: 'z', CREDITS: 'no',
  }), { CREDIT_MIN_ORDER_COUNT: '2', ERP_EXPORT_INTERVAL_MS: '180000', JWT_ACCESS_TTL_SECONDS: '900' });
});

test('readRuntimeConfig: en modo url no hay acceso; en compose filtra la respuesta', () => {
  assert.equal(readRuntimeConfig({ LOAD_DB_MODE: 'url' }).available, false);
  const spawn = () => ({ status: 0, stdout: JSON.stringify({ CREDIT_ORPHAN_ORDER_SECONDS: '120', JWT_SECRET: 'nunca' }) });
  const config = readRuntimeConfig({ LOAD_DB_MODE: 'compose' }, { spawn });
  assert.equal(config.available, true);
  assert.deepEqual(config.services.worker, { CREDIT_ORPHAN_ORDER_SECONDS: '120' });
  assert.doesNotMatch(JSON.stringify(config), /nunca/);
});
