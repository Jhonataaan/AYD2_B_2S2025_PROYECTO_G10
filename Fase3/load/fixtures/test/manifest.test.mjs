// Pruebas del manifest: revisión de secretos, redacción y escritura atómica.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { assertNoSecrets, ManifestError, manifestExists, readManifest, redact, writeManifest } from '../lib/manifest.mjs';
import { redactSqlError } from '../lib/db.mjs';

const FAKE_HASH = '$argon2id$v=19$m=19456,t=2,p=1$c2FsdHNhbHQ$aGFzaGhhc2hoYXNo';
const FAKE_JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJl';

test('assertNoSecrets acepta un manifest normal', () => {
  assert.doesNotThrow(() => assertNoSecrets({
    runId: 'abc123',
    planned: { userEmails: ['load-abc123-u00001@example.com'], skus: [{ code: 'LOAD-ABC123-THROUGHPUT', stockKey: 'load-abc123-stock-throughput' }] },
    created: { stock: [{ idempotencyKey: 'load-abc123-stock-throughput' }] },
  }));
});

test('assertNoSecrets rechaza claves sensibles, hashes, tokens, URLs con contraseña y secretos conocidos', () => {
  const cases = [
    { password: 'x' },
    { users: [{ passwordHash: 'x' }] },
    { accessToken: 'x' },
    { databaseUrl: 'x' },
    { note: FAKE_HASH },
    { note: FAKE_JWT },
    { note: 'postgresql://sgo:clave@db:5432/sgo' },
    { note: 'contiene MiClaveSecreta dentro' },
  ];
  for (const manifest of cases) {
    assert.throws(() => assertNoSecrets(manifest, ['MiClaveSecreta']), ManifestError, JSON.stringify(manifest));
  }
});

test('redact y redactSqlError ocultan hashes, tokens, contraseñas y filas de DETAIL', () => {
  const text = `fallo ${FAKE_HASH} ${FAKE_JWT} postgresql://sgo:clave@db:5432/sgo MiClaveSecreta`;
  const clean = redact(text, ['MiClaveSecreta']);
  for (const secret of [FAKE_HASH, FAKE_JWT, ':clave@', 'MiClaveSecreta']) assert.ok(!clean.includes(secret), secret);
  assert.doesNotThrow(() => assertNoSecrets({ message: clean }, ['MiClaveSecreta']));

  const pgError = [
    'ERROR:  new row for relation "users" violates check constraint "chk_users_email_normalized"',
    `DETAIL:  Failing row contains (1, LOAD@EXAMPLE.COM, null, ${FAKE_HASH}, x).`,
  ].join('\n');
  const sqlClean = redactSqlError(pgError);
  assert.ok(sqlClean.includes('chk_users_email_normalized'));
  assert.ok(!sqlClean.includes('argon2'));
  assert.ok(!sqlClean.includes('Failing row'));
});

test('writeManifest escribe de forma atómica y no deja archivos temporales', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'load-manifest-'));
  const env = { LOAD_RUNS_DIR: dir };
  try {
    assert.equal(manifestExists('abc123', env), false);
    const written = writeManifest({ runId: 'abc123', status: 'preparing' }, { env });
    assert.ok(written.updatedAt);
    assert.deepEqual(readManifest('abc123', env).status, 'preparing');
    assert.deepEqual(readdirSync(path.join(dir, 'abc123')), ['manifest.json']);
    assert.throws(() => writeManifest({ runId: 'abc123', token: 'x' }, { env }), ManifestError);
    assert.equal(readManifest('abc123', env).status, 'preparing', 'un manifest rechazado no reemplaza al anterior');
    assert.throws(() => writeManifest({ runId: '../fuera' }, { env }), /run-id inválido/);
    assert.equal(existsSync(path.join(dir, 'fuera')), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
