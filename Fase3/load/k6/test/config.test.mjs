// Pruebas de lib/config.js (módulo puro, sin k6).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyOverrides, buildScenario, maxVus, parseDurationSeconds, parseProfile, plannedDurationSeconds,
  ProfileError, setupTimeoutSeconds,
} from '../lib/config.js';

const base = {
  id: 'load-01', executor: 'constant-vus', vus: 25, duration: '10m', rampUp: '1m',
  creditRatio: 0, thinkTimeMs: 1000, users: 25, quantity: 1, thresholds: {},
};

test('parseDurationSeconds acepta h/m/s y rechaza formatos inválidos', () => {
  assert.equal(parseDurationSeconds('45s'), 45);
  assert.equal(parseDurationSeconds('10m'), 600);
  assert.equal(parseDurationSeconds('1h2m3s'), 3723);
  for (const value of ['', '10', '1d', 'abc', '-5s']) assert.throws(() => parseDurationSeconds(value), ProfileError);
});

test('constant-vus con rampUp se ejecuta como ramping-vus con subida y meseta', () => {
  const p = parseProfile(JSON.stringify(base));
  assert.deepEqual(buildScenario(p), {
    gracefulStop: '30s',
    executor: 'ramping-vus',
    startVUs: 0,
    stages: [{ duration: '1m', target: 25 }, { duration: '10m', target: 25 }],
    gracefulRampDown: '30s',
  });
  assert.equal(plannedDurationSeconds(p), 660);
  assert.equal(maxVus(p), 25);
});

test('constant-vus sin rampUp queda como constant-vus', () => {
  const p = parseProfile(JSON.stringify({ ...base, rampUp: undefined }));
  assert.deepEqual(buildScenario(p), { gracefulStop: '30s', executor: 'constant-vus', vus: 25, duration: '10m' });
});

test('modelos abiertos usan maxVUs como VUs máximos', () => {
  const p = parseProfile(JSON.stringify({
    id: 'load-04', executor: 'constant-arrival-rate', rate: 5, timeUnit: '1s', duration: '30m',
    preAllocatedVUs: 20, maxVUs: 40, users: 40,
  }));
  assert.equal(maxVus(p), 40);
  assert.equal(buildScenario(p).executor, 'constant-arrival-rate');
  assert.equal(plannedDurationSeconds(p), 1800);
});

test('overrides de entorno reducen el perfil y los usuarios siguen a los VUs', () => {
  const p = applyOverrides(parseProfile(JSON.stringify(base)), {
    LOAD_VUS: '5', LOAD_DURATION: '60s', LOAD_RAMP_UP: '10s', LOAD_THROUGHPUT_ITERATIONS: '300',
  });
  assert.equal(p.vus, 5);
  assert.equal(p.users, 5);
  assert.equal(p.duration, '60s');
  assert.equal(p.stock.throughputIterations, 300);
  assert.equal(plannedDurationSeconds(p), 70);
});

test('rechaza perfiles inválidos', () => {
  assert.throws(() => parseProfile('no json'), /JSON/);
  assert.throws(() => parseProfile(JSON.stringify({ ...base, executor: 'per-vu-iterations' })), /no soportado/);
  assert.throws(() => parseProfile(JSON.stringify({ ...base, users: 10 })), /users \(10\) debe ser >= VUs/);
  assert.throws(() => parseProfile(JSON.stringify({ ...base, creditRatio: 1.5 })), /entre 0 y 1/);
  assert.throws(() => parseProfile(JSON.stringify({ ...base, id: 'Load 01' })), /id de perfil/);
  assert.throws(() => parseProfile(JSON.stringify({ ...base, thresholds: [] })), /thresholds/);
});

test('thresholds vacío por defecto', () => {
  const p = parseProfile(JSON.stringify({ ...base, thresholds: undefined }));
  assert.deepEqual(p.thresholds, {});
});

test('setupTimeout escala con los logins y nunca baja de 60 s', () => {
  assert.equal(setupTimeoutSeconds(5), 60);
  assert.equal(setupTimeoutSeconds(25), 105);
  assert.equal(setupTimeoutSeconds(200), 630);
});
