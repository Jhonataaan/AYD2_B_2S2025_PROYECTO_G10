// Pruebas de lib/mix.js (elección determinista de ruta, sin k6).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chooseRoute, fnv1a32, mixValue, ROUTE } from '../lib/mix.js';

test('fnv1a32 coincide con los vectores de referencia de FNV-1a', () => {
  assert.equal(fnv1a32(''), 0x811c9dc5);
  assert.equal(fnv1a32('a'), 0xe40c292c);
  assert.equal(fnv1a32('foobar'), 0xbf9cf968);
});

test('la ruta es determinista: misma semilla, VU e iteración dan la misma ruta', () => {
  const routes = (seed) => Array.from({ length: 200 }, (_, i) => chooseRoute(seed, (i % 7) + 1, i, 0.3));
  assert.deepEqual(routes('abc123'), routes('abc123'));
  assert.notDeepEqual(routes('abc123'), routes('xyz789'));
});

test('creditRatio 0 y 1 son exactos', () => {
  for (let i = 0; i < 100; i += 1) {
    assert.equal(chooseRoute('abc123', 1, i, 0), ROUTE.TRADITIONAL);
    assert.equal(chooseRoute('abc123', 1, i, 1), ROUTE.CREDIT);
  }
});

test('la proporción converge a creditRatio', () => {
  for (const ratio of [0.1, 0.3, 0.5, 0.9]) {
    let credit = 0;
    const total = 20000;
    for (let i = 0; i < total; i += 1) {
      if (chooseRoute('20261013021352b17a', (i % 25) + 1, Math.floor(i / 25), ratio) === ROUTE.CREDIT) credit += 1;
    }
    assert.ok(Math.abs(credit / total - ratio) < 0.015, `ratio ${ratio}: ${credit / total}`);
  }
});

test('mixValue está en [0, 1)', () => {
  for (let i = 0; i < 1000; i += 1) {
    const value = mixValue('s', i % 5, i);
    assert.ok(value >= 0 && value < 1);
  }
});
