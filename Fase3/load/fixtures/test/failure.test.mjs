// Pruebas del manejo de un prepare fallido con una base simulada (sin Docker).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handlePrepareFailure } from '../lib/failure.mjs';
import { assertNoSecrets } from '../lib/manifest.mjs';

const SECRET = 'MiClaveDeInventario';
const FAKE_HASH = '$argon2id$v=19$m=19456,t=2,p=1$c2FsdA$aGFzaA';

function setup({ db }) {
  const saves = [];
  const logs = [];
  const steps = [{ name: 'users', status: 'done' }, { name: 'stock:login', status: 'started' }];
  const input = {
    error: new Error(`POST /auth/login respondió HTTP 401 (${SECRET})`),
    db,
    runId: 'abc123',
    steps,
    secretValues: [SECRET],
    save: (changes) => saves.push(changes),
    log: (line) => logs.push(line),
  };
  return { input, saves, logs, steps };
}

test('si la desactivación falla, se relanza el error original y failureCleanup guarda el mensaje redactado', () => {
  const db = {
    scriptJson() {
      throw new Error(`conexión rechazada al desactivar ${FAKE_HASH} con ${SECRET}`);
    },
  };
  const { input, saves, logs, steps } = setup({ db });

  assert.throws(() => handlePrepareFailure(input), (thrown) => thrown === input.error);

  assert.equal(saves.length, 1);
  const [saved] = saves;
  assert.equal(saved.status, 'failed');
  assert.equal(saved.error.step, 'stock:login');
  assert.ok(!saved.error.message.includes(SECRET), 'el mensaje original queda redactado');
  assert.match(saved.failureCleanup.error, /conexión rechazada al desactivar/);
  for (const text of [saved.failureCleanup.error, ...logs]) {
    assert.ok(!text.includes(SECRET), 'no debe aparecer el secreto');
    assert.ok(!/\$argon2/i.test(text), 'no debe aparecer el hash');
  }
  assert.doesNotThrow(() => assertNoSecrets(saved, [SECRET]));
  assert.equal(steps.at(-1).status, 'failed');
  assert.ok(logs.some((line) => line.includes('No se pudieron desactivar')));
});

test('si la desactivación funciona, se guardan sus conteos y se relanza el error original', () => {
  const counts = {
    skus: { found: 2, deactivated: 2, alreadyInactive: 0 },
    products: { found: 2, deactivated: 2, alreadyInactive: 0 },
  };
  const calls = [];
  const db = {
    scriptJson(sqlText, params) {
      calls.push(params);
      return counts;
    },
  };
  const { input, saves } = setup({ db });

  assert.throws(() => handlePrepareFailure(input), (thrown) => thrown === input.error);
  assert.deepEqual(saves[0].failureCleanup, counts);
  assert.equal(calls[0].run_id, 'abc123', 'desactiva por el run-id exacto');
});

test('si el manifest no pasa la revisión de secretos, se guarda sin el mensaje y se relanza el original', () => {
  const db = { scriptJson: () => ({ skus: { deactivated: 0 }, products: { deactivated: 0 } }) };
  const { input, saves } = setup({ db });
  let first = true;
  input.save = (changes) => {
    if (first) {
      first = false;
      throw new Error('revisión de secretos');
    }
    saves.push(changes);
  };

  assert.throws(() => handlePrepareFailure(input), (thrown) => thrown === input.error);
  assert.equal(saves.length, 1);
  assert.match(saves[0].error.message, /omitido/);
  assert.deepEqual(saves[0].failureCleanup, { omitted: true });
});
