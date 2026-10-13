// Pruebas de las funciones puras de lib/warmup.mjs (sin red ni base de datos).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assertAllEligible, eligibilitySummary, erpJobsState, warmupKey, WarmupError } from '../lib/warmup.mjs';

test('warmupKey cumple el formato de Idempotency-Key y es único por cliente y checkout', () => {
  const keys = [warmupKey('abc123', 0, 1), warmupKey('abc123', 0, 2), warmupKey('abc123', 1, 1)];
  assert.deepEqual(keys, ['load-abc123-warmup-u00001-c1', 'load-abc123-warmup-u00001-c2', 'load-abc123-warmup-u00002-c1']);
  for (const key of keys) assert.match(key, /^[a-zA-Z0-9._:-]{8,128}$/);
});

test('erpJobsState espera hasta que todos los jobs estén en SUCCESS', () => {
  assert.deepEqual(erpJobsState([{ status: 'PENDING', count: 3 }, { status: 'SUCCESS', count: 1 }], 4).done, false);
  assert.deepEqual(erpJobsState([{ status: 'SUCCESS', count: 3 }], 4).done, false); // falta un job por encolar
  assert.deepEqual(erpJobsState([{ status: 'SUCCESS', count: 4 }], 4), { done: true, ok: true, counts: { SUCCESS: 4 }, total: 4 });
});

test('erpJobsState falla en cuanto un job llega a DEAD_LETTER', () => {
  const state = erpJobsState([{ status: 'SUCCESS', count: 3 }, { status: 'DEAD_LETTER', count: 1 }], 4);
  assert.equal(state.done, true);
  assert.equal(state.ok, false);
});

test('eligibilitySummary agrupa por estado y motivo, y assertAllEligible exige todos ELIGIBLE', () => {
  const summary = eligibilitySummary([
    { status: 'ELIGIBLE', reasons: [] },
    { status: 'ELIGIBLE', reasons: [] },
    { status: 'INELIGIBLE', reasons: ['INSUFFICIENT_HISTORY'] },
  ]);
  assert.deepEqual(summary, { ELIGIBLE: 2, 'INELIGIBLE:INSUFFICIENT_HISTORY': 1 });
  assert.throws(() => assertAllEligible(summary, 3), WarmupError);
  assert.doesNotThrow(() => assertAllEligible({ ELIGIBLE: 3 }, 3));
});
