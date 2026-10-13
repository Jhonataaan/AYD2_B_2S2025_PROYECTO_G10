// Pruebas de las partes puras de db.mjs (sin Docker ni base de datos).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildInvocation, DbError, paramArgs, pgEnvFromUrl } from '../lib/db.mjs';

test('paramArgs pasa cada valor como variable de psql, sin tocar el texto SQL', () => {
  const args = paramArgs({ email: "o'brien@example.com", qty: 3, ok: true, ids: ['a', "b'c"] });
  assert.deepEqual(args, [
    '-v', "email=o'brien@example.com",
    '-v', 'qty=3',
    '-v', 'ok=true',
    '-v', 'ids=["a","b\'c"]',
  ]);
});

test('paramArgs rechaza nombres inválidos o que chocan con variables de psql', () => {
  for (const name of ['ON_ERROR_STOP', 'a-b', '1x', 'x y', '']) {
    assert.throws(() => paramArgs({ [name]: '1' }), DbError);
  }
});

test('paramArgs rechaza null, undefined, NaN y caracteres nulos', () => {
  assert.throws(() => paramArgs({ a: null }), /NULL explícito/);
  assert.throws(() => paramArgs({ a: undefined }), DbError);
  assert.throws(() => paramArgs({ a: Number.NaN }), /número finito/);
  assert.throws(() => paramArgs({ a: 'x\0y' }), /carácter nulo/);
});

test('pgEnvFromUrl descompone la URL y decodifica la contraseña', () => {
  const env = pgEnvFromUrl('postgresql://carga:p%40ss%3Aword@db.example.com:6543/sgo?sslmode=require');
  assert.deepEqual(env, {
    PGHOST: 'db.example.com',
    PGPORT: '6543',
    PGUSER: 'carga',
    PGDATABASE: 'sgo',
    PGPASSWORD: 'p@ss:word',
    PGSSLMODE: 'require',
  });
});

test('pgEnvFromUrl rechaza URL incompleta o de otro protocolo', () => {
  assert.throws(() => pgEnvFromUrl('mysql://u:p@h/db'), /postgres/);
  assert.throws(() => pgEnvFromUrl('postgresql://h:5432/'), /host, usuario/);
  assert.throws(() => pgEnvFromUrl('::'), /no es una URL válida/);
});

test('modo url: la contraseña no aparece en argumentos ni en la descripción', () => {
  const secret = 'S3cr3t-no-debe-salir';
  for (const extra of [{}, { LOAD_PSQL_DOCKER_IMAGE: 'postgres:17-alpine' }]) {
    const invocation = buildInvocation({
      LOAD_DB_MODE: 'url',
      DATABASE_URL: `postgresql://carga:${secret}@127.0.0.1:15432/sgo`,
      ...extra,
    });
    const visible = [invocation.command, ...invocation.args, invocation.describe].join(' ');
    assert.ok(!visible.includes(secret), 'la contraseña quedó visible');
    assert.equal(invocation.env.PGPASSWORD, secret);
    assert.equal(invocation.env.DATABASE_URL, undefined);
    assert.equal(invocation.dbHost, '127.0.0.1');
  }
});

test('modo compose usa el proyecto indicado y no expone credenciales', () => {
  const invocation = buildInvocation({ LOAD_COMPOSE_PROJECT: 'sgo-diag', DB_USER: 'sgo', DB_NAME: 'sgo' });
  assert.equal(invocation.command, 'docker');
  assert.deepEqual(invocation.args.slice(0, 5), ['compose', '-p', 'sgo-diag', 'exec', '-T']);
  assert.equal(invocation.dbHost, null);
  const withEnvFile = buildInvocation({ LOAD_COMPOSE_ENV_FILE: 'vacio.env' });
  assert.equal(withEnvFile.args[1], '--env-file');
  assert.ok(withEnvFile.args[2].endsWith('vacio.env'));
});

test('modo desconocido o url sin DATABASE_URL fallan con mensaje claro', () => {
  assert.throws(() => buildInvocation({ LOAD_DB_MODE: 'ssh' }), /compose o url/);
  assert.throws(() => buildInvocation({ LOAD_DB_MODE: 'url' }), /requiere DATABASE_URL/);
});
