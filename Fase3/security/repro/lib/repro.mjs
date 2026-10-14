/**
 * Utilidades comunes de las reproducciones de SGO3-14 (Node ESM, sin dependencias).
 *
 * Solo contra la pila local del proyecto compose aislado `sgo-diag`:
 *   - TARGET_URL debe apuntar a localhost, 127.0.0.1 o [::1].
 *   - El acceso SQL es por `docker compose -p sgo-diag exec postgres` (modo compose
 *     del harness de carga); cualquier otro modo o proyecto se rechaza.
 * Los datos los crea y limpia el harness (Fase3/load/fixtures/prepare.mjs y
 * cleanup.mjs), etiquetados con un run-id propio: el script no toca datos ajenos.
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDb } from '../../../load/fixtures/lib/db.mjs';
import { readManifest } from '../../../load/fixtures/lib/manifest.mjs';
import { makeRunId } from '../../../load/fixtures/lib/plan.mjs';

const LIB_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(LIB_DIR, '..', '..', '..', '..');
const FIXTURES_DIR = path.join(REPO_ROOT, 'Fase3', 'load', 'fixtures');
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
export const REQUIRED_PROJECT = 'sgo-diag';

export class ReproError extends Error {}

/** Rechaza cualquier destino que no sea la pila local sgo-diag. */
export function assertLocalTarget(env = process.env) {
  const problems = [];
  let url;
  try {
    url = new URL(env.TARGET_URL ?? '');
  } catch {
    problems.push('TARGET_URL no es una URL válida (ej. http://localhost:18080/api).');
  }
  if (url && !LOCAL_HOSTS.has(url.hostname)) problems.push(`TARGET_URL apunta a "${url.hostname}": solo se admite localhost.`);
  if (url && (url.username || url.password)) problems.push('TARGET_URL no puede llevar credenciales.');
  if ((env.LOAD_DB_MODE ?? 'compose') !== 'compose') problems.push('Solo se admite LOAD_DB_MODE=compose.');
  if (env.LOAD_COMPOSE_PROJECT !== REQUIRED_PROJECT) problems.push(`LOAD_COMPOSE_PROJECT debe ser "${REQUIRED_PROJECT}".`);
  if (!env.LOAD_CLIENT_PASSWORD || !env.LOAD_STOCK_PASSWORD) problems.push('Faltan LOAD_CLIENT_PASSWORD y LOAD_STOCK_PASSWORD (solo por entorno).');
  if (problems.length > 0) throw new ReproError(`Destino rechazado:\n  - ${problems.join('\n  - ')}`);
  return url.toString().replace(/\/+$/, '');
}

/** Petición HTTP que devuelve estado y cuerpo, sin lanzar por códigos 4xx/5xx. */
export function createClient(baseUrl) {
  return async function call(method, route, { token, body, idempotencyKey } = {}) {
    const headers = {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {}),
    };
    const response = await fetch(`${baseUrl}${route}`, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(30000),
    });
    const text = await response.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    return { status: response.status, body: data };
  };
}

export async function login(call, email, password) {
  const res = await call('POST', '/auth/login', { body: { identifier: email, password } });
  if (res.status >= 300 || !res.body?.accessToken) throw new ReproError(`Login de ${email} respondió HTTP ${res.status}.`);
  return res.body.accessToken;
}

export async function fillCart(call, token, skuId, quantity = 1) {
  await call('DELETE', '/carts/current', { token });
  const res = await call('POST', '/carts/current/items', { token, body: { skuId, quantity } });
  if (res.status >= 300) throw new ReproError(`Agregar al carrito respondió HTTP ${res.status}: ${brief(res.body)}`);
  return res;
}

/** Enmascara un dato personal: conserva la primera letra y la longitud. */
export function mask(value) {
  if (value === undefined || value === null || value === '') return String(value);
  const text = String(value);
  return `${text[0]}${'*'.repeat(Math.max(text.length - 1, 0))}`;
}

/** Copia de la entrega con nombre, teléfono y dirección enmascarados. */
export function maskDelivery(delivery) {
  if (!delivery || typeof delivery !== 'object') return delivery;
  const masked = { ...delivery };
  for (const field of ['recipientName', 'phone', 'addressLine', 'city', 'department', 'notes']) {
    if (field in masked) masked[field] = mask(masked[field]);
  }
  return masked;
}

/** Resumen corto de un cuerpo de error, sin volcar la respuesta completa. */
export function brief(body) {
  if (body && typeof body === 'object') {
    const detail = [body.code, body.title, body.message, Array.isArray(body.detail) ? body.detail.join(', ') : body.detail]
      .flat().filter((part) => typeof part === 'string' && part).join(' — ');
    return (detail || JSON.stringify(body)).slice(0, 200);
  }
  return String(body ?? '').slice(0, 200);
}

export function db(env = process.env) {
  return createDb(env);
}

/** Saldo de un SKU en una ubicación: físico, reservado y disponible. */
export function balance(database, skuId, location) {
  const [row] = database.query(`
    SELECT b.physical, b.reserved, b.physical - b.reserved AS available
      FROM inventory.inventory_balances b
     WHERE b.sku_id = :'sku_id'::uuid AND b.location_id = :'location'
  `, { sku_id: skuId, location });
  return row ?? { physical: null, reserved: null, available: null };
}

function runNode(script, args, env) {
  const result = spawnSync(process.execPath, [path.join(FIXTURES_DIR, script), ...args], {
    cwd: REPO_ROOT, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  });
  return { code: result.status, out: `${result.stdout ?? ''}${result.stderr ?? ''}` };
}

/**
 * Crea los datos de la reproducción con prepare.mjs (clientes, SKU y stock del
 * run-id) y devuelve el manifest. Con creditUsers > 0 calienta esos clientes.
 */
export function prepareRun({ users, creditUsers = 0, contentionStock = 10, throughputIterations = 20, env = process.env }) {
  const runId = `sec${makeRunId().slice(-14)}`.slice(0, 24);
  const fixtureEnv = {
    ...env,
    LOAD_ALLOWED_HOSTS: new URL(env.TARGET_URL).hostname,
    LOAD_TEST_CONFIRM: new URL(env.TARGET_URL).hostname,
    LOAD_TARGET_ENV: 'local',
  };
  console.log(`[prepare] run-id ${runId}: ${users} clientes (${creditUsers} de crédito), contención ${contentionStock}`);
  const result = runNode('prepare.mjs', [
    '--users', String(users), '--throughput-iterations', String(throughputIterations), '--credit-users', String(creditUsers),
    '--contention-stock', String(contentionStock), '--run-id', runId,
  ], fixtureEnv);
  if (result.code !== 0) {
    console.log(result.out.split('\n').slice(-15).join('\n'));
    cleanupRun(runId, env);
    throw new ReproError(`prepare.mjs terminó con código ${result.code}.`);
  }
  const manifest = readManifest(runId, fixtureEnv);
  const sku = (role) => manifest.created.skus.find((entry) => entry.role === role);
  return {
    runId,
    emails: manifest.planned.userEmails,
    location: manifest.parameters.location,
    throughput: sku('throughput'),
    contention: sku('contention'),
  };
}

/** Limpia lo creado por el run-id (reservas activas, SKU y clientes) con cleanup.mjs. */
export function cleanupRun(runId, env = process.env) {
  const host = new URL(env.TARGET_URL).hostname;
  const result = runNode('cleanup.mjs', ['--run-id', runId], {
    ...env, LOAD_ALLOWED_HOSTS: host, LOAD_TEST_CONFIRM: host, LOAD_TARGET_ENV: 'local',
  });
  const lines = result.out.split('\n').filter((line) => /saldo|desactiv|liber|coherente|ya estaba/i.test(line));
  console.log(`[cleanup] ${runId}: código ${result.code}`);
  for (const line of lines.slice(0, 12)) console.log(`  ${line.trim()}`);
  return result.code;
}

/** Imprime el veredicto de un caso en una línea reconocible. */
export function verdict(id, outcome, detail) {
  console.log(`\n>>> ${id}: ${outcome} — ${detail}`);
  return { id, outcome, detail };
}
