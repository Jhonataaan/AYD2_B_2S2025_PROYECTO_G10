// Todos los perfiles versionados deben validar y tener un plan sin avisos:
// stock suficiente y crédito dentro de la capacidad del barrido (25 órdenes/min).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildScenario, parseProfile } from '../k6/lib/config.js';
import { planRun, SWEEP_ORDERS_PER_MINUTE } from '../lib/stock-plan.mjs';

const PROFILES_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'k6', 'profiles');
const load = (file) => parseProfile(readFileSync(file, 'utf8'));
const full = readdirSync(PROFILES_DIR).filter((name) => name.endsWith('.json')).sort();
const reduced = readdirSync(path.join(PROFILES_DIR, 'reducidos')).filter((name) => name.endsWith('.json')).sort();

test('existen LOAD-01 a LOAD-05 y su versión reducida', () => {
  const expected = ['load-01.json', 'load-02.json', 'load-03.json', 'load-04.json', 'load-05.json'];
  assert.deepEqual(full, expected);
  assert.deepEqual(reduced, expected);
});

for (const [dir, files] of [[PROFILES_DIR, full], [path.join(PROFILES_DIR, 'reducidos'), reduced]]) {
  for (const name of files) {
    test(`${path.basename(dir)}/${name}: valida, sin avisos y con crédito acotado al barrido`, () => {
      const profile = load(path.join(dir, name));
      const plan = planRun(profile);
      assert.deepEqual(plan.warnings, []);
      assert.equal(profile.thresholds && Object.keys(profile.thresholds).length, 0, 'sin SLO aprobados no hay thresholds');
      if (plan.decisions.creditOrders > 0) {
        const minutes = plan.duration.k6Seconds / 60;
        assert.ok(plan.decisions.creditOrders / minutes <= SWEEP_ORDERS_PER_MINUTE * 1.05,
          `${name}: ${plan.decisions.creditOrders} órdenes de crédito en ${minutes.toFixed(1)} min`);
      }
    });
  }
}

test('cada reducido conserva la ruta y la forma de su perfil completo', () => {
  for (const name of full) {
    const a = load(path.join(PROFILES_DIR, name));
    const b = load(path.join(PROFILES_DIR, 'reducidos', name));
    assert.equal(buildScenario(b).executor, buildScenario(a).executor, name);
    assert.equal(b.creditRatio, a.creditRatio, name);
    assert.equal(b.thinkTimeMs, a.thinkTimeMs, name);
  }
});

test('los cinco perfiles difieren en ruta o en forma de carga', () => {
  const signature = (profile) => `${buildScenario(profile).executor}|${profile.creditRatio}`;
  const signatures = full.map((name) => signature(load(path.join(PROFILES_DIR, name))));
  assert.equal(new Set(signatures).size, 5, signatures.join(', '));
});
