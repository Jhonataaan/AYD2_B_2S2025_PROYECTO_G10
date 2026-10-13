// Pruebas de renameWithRetry: la escritura atómica del manifest reintenta ante
// bloqueos transitorios de Windows (EPERM/EBUSY/EACCES) y no oculta otros errores.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renameWithRetry } from '../lib/manifest.mjs';

const failing = (codes) => {
  let calls = 0;
  return {
    get calls() { return calls; },
    rename() {
      const code = codes[calls];
      calls += 1;
      if (code) throw Object.assign(new Error(code), { code });
    },
  };
};

test('reintenta EPERM y EBUSY hasta que el renombrado funciona', () => {
  const fake = failing(['EPERM', 'EBUSY']);
  assert.equal(renameWithRetry('a', 'b', { rename: fake.rename, delayMs: 1 }), 3);
  assert.equal(fake.calls, 3);
});

test('no reintenta errores que no son transitorios', () => {
  const fake = failing(['ENOENT']);
  assert.throws(() => renameWithRetry('a', 'b', { rename: fake.rename, delayMs: 1 }), /ENOENT/);
  assert.equal(fake.calls, 1);
});

test('se rinde tras el número máximo de intentos', () => {
  const fake = failing(['EPERM', 'EPERM', 'EPERM']);
  assert.throws(() => renameWithRetry('a', 'b', { rename: fake.rename, attempts: 3, delayMs: 1 }), /EPERM/);
  assert.equal(fake.calls, 3);
});
