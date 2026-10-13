// Pruebas del manifest impreso (prepare --print-manifest) y de su recuperación
// desde los logs del Cloud Run Job (run-profile --external-fixtures).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractManifest, MANIFEST_BEGIN, MANIFEST_END, ManifestError, manifestPrintBlock } from '../lib/manifest.mjs';

const manifest = {
  schemaVersion: 1,
  runId: 'abc123',
  status: 'ready',
  target: { hostname: 'api.example.invalid', targetEnv: 'staging' },
  created: { users: [{ id: 'u1', email: 'load-abc123-u00001@example.com' }] },
};

test('manifestPrintBlock imprime el manifest en una línea JSON entre marcadores', () => {
  const lines = manifestPrintBlock(manifest).split('\n');
  assert.equal(lines.length, 3);
  assert.equal(lines[0], `${MANIFEST_BEGIN} abc123`);
  assert.deepEqual(JSON.parse(lines[1]), manifest);
  assert.equal(lines[2], `${MANIFEST_END} abc123`);
});

test('manifestPrintBlock rechaza un manifest con secretos', () => {
  assert.throws(() => manifestPrintBlock({ ...manifest, note: 'clave-super-secreta' }, ['clave-super-secreta']), ManifestError);
  assert.throws(() => manifestPrintBlock({ ...manifest, password: 'x' }), ManifestError);
});

test('extractManifest lee un JSON directo', () => {
  assert.deepEqual(extractManifest(JSON.stringify(manifest, null, 2)), manifest);
});

test('extractManifest lee el bloque de un log con prefijos de tiempo y otras líneas', () => {
  const block = manifestPrintBlock(manifest).split('\n');
  const log = [
    '2026-10-13T05:00:00Z Corrida abc123 lista.',
    `2026-10-13T05:00:01Z ${block[0]}`,
    `2026-10-13T05:00:01Z ${block[1]}`,
    `2026-10-13T05:00:01Z ${block[2]}`,
  ].join('\n');
  assert.deepEqual(extractManifest(log), manifest);
});

test('extractManifest tolera el orden inverso de gcloud logging read (lo más reciente primero)', () => {
  const reversed = manifestPrintBlock(manifest).split('\n').reverse().join('\n');
  assert.deepEqual(extractManifest(reversed), manifest);
});

test('extractManifest falla con un mensaje claro si no hay manifest', () => {
  assert.throws(() => extractManifest('solo logs sin bloque'), /no es JSON ni contiene el bloque/);
  assert.throws(() => extractManifest(`${MANIFEST_BEGIN} abc123\nno es json\n${MANIFEST_END}`), ManifestError);
});
