// Pruebas de la salvaguarda de destino. Ejecutar: node --test Fase3/load/fixtures/test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assertSafeTarget, GuardError } from '../lib/guard.mjs';

const base = {
  TARGET_URL: 'http://localhost:8080/api',
  LOAD_ALLOWED_HOSTS: 'localhost,127.0.0.1',
  LOAD_TEST_CONFIRM: 'localhost',
  LOAD_TARGET_ENV: 'local',
};

function problemsOf(env, options) {
  try {
    assertSafeTarget(env, options);
  } catch (error) {
    assert.ok(error instanceof GuardError);
    return error.problems;
  }
  assert.fail('se esperaba GuardError');
}

test('acepta un host permitido con la confirmación correcta', () => {
  const result = assertSafeTarget(base);
  assert.equal(result.hostname, 'localhost');
  assert.equal(result.targetUrl, 'http://localhost:8080/api');
  assert.equal(result.targetEnv, 'local');
});

test('acepta un host remoto permitido sin distinguir mayúsculas', () => {
  const result = assertSafeTarget({
    ...base,
    TARGET_URL: 'https://Staging.Example.com/api/',
    LOAD_ALLOWED_HOSTS: ' staging.example.com ',
    LOAD_TEST_CONFIRM: 'STAGING.example.com',
    LOAD_TARGET_ENV: 'staging',
  });
  assert.equal(result.hostname, 'staging.example.com');
  assert.equal(result.targetUrl, 'https://Staging.Example.com/api');
});

test('rechaza un host fuera de la lista', () => {
  const problems = problemsOf({ ...base, TARGET_URL: 'http://otro.example.com/api', LOAD_TEST_CONFIRM: 'otro.example.com' });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /no está en LOAD_ALLOWED_HOSTS/);
});

test('no acepta comodines ni subdominios', () => {
  const problems = problemsOf({
    ...base,
    TARGET_URL: 'http://api.localhost/api',
    LOAD_TEST_CONFIRM: 'api.localhost',
    LOAD_ALLOWED_HOSTS: 'localhost,*.localhost',
  });
  assert.match(problems.join('\n'), /"api\.localhost" no está en LOAD_ALLOWED_HOSTS/);
});

test('rechaza la confirmación ausente', () => {
  const problems = problemsOf({ ...base, LOAD_TEST_CONFIRM: undefined });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /Falta LOAD_TEST_CONFIRM.*"localhost"/);
});

test('rechaza una confirmación distinta del hostname (incluido YES)', () => {
  for (const confirm of ['YES', '127.0.0.1', 'localhost.example']) {
    const problems = problemsOf({ ...base, LOAD_TEST_CONFIRM: confirm });
    assert.equal(problems.length, 1);
    assert.match(problems[0], /no coincide con el hostname destino/);
  }
});

test('acepta solo los entornos de la lista blanca, sin distinguir mayúsculas', () => {
  for (const value of ['local', 'dev', 'staging', 'test', ' STAGING ']) {
    assert.equal(assertSafeTarget({ ...base, LOAD_TARGET_ENV: value }).targetEnv, value.trim().toLowerCase());
  }
});

test('rechaza producción y cualquier entorno fuera de la lista blanca', () => {
  for (const value of ['production', 'PROD', 'prd', 'producción', 'live', 'ci', 'qa', 'local2', 'dev,prod']) {
    const problems = problemsOf({ ...base, LOAD_TARGET_ENV: value });
    assert.equal(problems.length, 1, value);
    assert.match(problems[0], /no está permitido: usa local, dev, staging, test/);
  }
});

test('exige declarar el tipo de entorno', () => {
  const problems = problemsOf({ ...base, LOAD_TARGET_ENV: '' });
  assert.match(problems[0], /Falta LOAD_TARGET_ENV/);
});

test('rechaza el host de la base remota si no está permitido', () => {
  const problems = problemsOf(base, { extraHosts: ['db.example.com'] });
  assert.equal(problems.length, 1);
  assert.match(problems[0], /base de datos "db\.example\.com"/);
  assert.doesNotThrow(() => assertSafeTarget(base, { extraHosts: ['127.0.0.1'] }));
});

test('rechaza URL inválida, protocolo no http y credenciales en la URL', () => {
  assert.match(problemsOf({ ...base, TARGET_URL: 'no es url' })[0], /no es una URL válida/);
  assert.match(problemsOf({ ...base, TARGET_URL: 'ftp://localhost/api' })[0], /http o https/);
  assert.match(problemsOf({ ...base, TARGET_URL: 'http://u:p@localhost/api' })[0], /usuario ni contraseña/);
});

test('reporta todos los problemas a la vez', () => {
  const problems = problemsOf({});
  assert.equal(problems.length, 4);
  for (const name of ['TARGET_URL', 'LOAD_ALLOWED_HOSTS', 'LOAD_TEST_CONFIRM', 'LOAD_TARGET_ENV']) {
    assert.ok(problems.some((problem) => problem.includes(name)), `falta mencionar ${name}`);
  }
});
