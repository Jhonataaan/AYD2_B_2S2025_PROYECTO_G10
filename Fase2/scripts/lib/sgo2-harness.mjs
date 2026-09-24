/**
 * Utilidades compartidas por la validación SGO2-12 (dominio de Javier) y el
 * reporte de hallazgos cruzados. Todo corre contra el stack real de
 * `docker compose` (nginx -> api/api-2 -> postgres, worker, pos):
 *   - HTTP real por nginx (http://localhost:8080/api), igual que el frontend.
 *   - Postgres real vía `docker compose exec postgres psql`, solo para
 *     fixtures (SKU de prueba aislado, adelantar `expires_at`) y para leer la
 *     "verdad de base" contra la que se comparan las respuestas de la API.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const FASE2_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const BASE_URL = process.env.SGO_BASE_URL ?? 'http://localhost:8080/api';
export const WEB_URL = process.env.SGO_WEB_URL ?? BASE_URL.replace(/\/api\/?$/, '');
export const EVIDENCE_DIR = path.join(FASE2_DIR, 'docs', 'fase2', 'evidencia', 'sgo2-12');
const DB_USER = process.env.DB_USER ?? 'sgo';
const DB_NAME = process.env.DB_NAME ?? 'sgo';
const SEED_PASSWORD = process.env.SGO_SEED_PASSWORD ?? '123456';

export const USERS = {
  admin: 'admin@megastore.com',
  inventory: 'inventario@megastore.com',
  client: 'cliente@megastore.com',
  logistics: 'logistica@megastore.com',
};

export class InfraError extends Error {}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function runId() {
  return new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '-');
}

// ---------------------------------------------------------------- docker/sql

export function compose(args, { quiet = false } = {}) {
  try {
    return execFileSync('docker', ['compose', ...args], {
      cwd: FASE2_DIR,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', quiet ? 'ignore' : 'pipe'],
    });
  } catch (error) {
    throw new InfraError(`docker compose ${args.join(' ')} falló: ${error.stderr ?? error.message}`);
  }
}

/** Ejecuta SQL en el Postgres del stack. Devuelve filas como objetos. */
export function sql(query) {
  const out = compose([
    'exec', '-T', 'postgres', 'psql', '-U', DB_USER, '-d', DB_NAME,
    '-X', '-q', '-v', 'ON_ERROR_STOP=1', '--csv', '-c', query,
  ]);
  const lines = out.split(/\r?\n/).filter((l) => l.length > 0);
  if (lines.length === 0) return [];
  const header = parseCsvLine(lines[0]);
  return lines.slice(1).map((line) => {
    const values = parseCsvLine(line);
    return Object.fromEntries(header.map((h, i) => [h, values[i]]));
  });
}

function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}

export const lit = (value) => `'${String(value).replace(/'/g, "''")}'`;

// ---------------------------------------------------------------- http

export async function api(method, route, { token, body, idem, headers = {} } = {}) {
  const init = {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(idem ? { 'Idempotency-Key': idem } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  };
  let response;
  try {
    response = await fetch(`${BASE_URL}${route}`, init);
  } catch (error) {
    throw new InfraError(`No se pudo conectar a ${BASE_URL}${route}: ${error.cause?.code ?? error.message}`);
  }
  const text = await response.text();
  let parsed = null;
  try { parsed = text ? JSON.parse(text) : null; } catch { parsed = text; }
  return { status: response.status, ok: response.ok, body: parsed };
}

export async function login(email) {
  const res = await api('POST', '/auth/login', { body: { identifier: email, password: SEED_PASSWORD } });
  if (!res.ok) throw new InfraError(`Login falló para ${email}: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.accessToken;
}

export async function loginAll() {
  const entries = await Promise.all(
    Object.entries(USERS).map(async ([role, email]) => [role, await login(email)]),
  );
  return Object.fromEntries(entries);
}

export function userId(email) {
  const [row] = sql(`SELECT id FROM identity.users WHERE email = ${lit(email)};`);
  if (!row) throw new InfraError(`El usuario semilla ${email} no existe (¿corriste identity-seed?).`);
  return row.id;
}

export async function assertStackUp() {
  try {
    const res = await fetch(`${WEB_URL}/nginx-health`);
    if (!res.ok) throw new Error(`nginx-health ${res.status}`);
  } catch (error) {
    throw new InfraError(
      `El stack no responde en ${WEB_URL} (${error.message}). Levántalo con: docker compose up -d --build (desde Fase2/).`,
    );
  }
  compose(['exec', '-T', 'postgres', 'pg_isready', '-U', DB_USER, '-d', DB_NAME], { quiet: true });
}

// ---------------------------------------------------------------- fixtures

/**
 * SKU de prueba aislado por corrida: ninguna otra ubicación ni reserva previa
 * lo toca, así cada escenario arranca de un saldo exacto y conocido.
 */
export function createTestSku(label, { price = '100.00' } = {}) {
  const categoryId = randomUUID();
  const productId = randomUUID();
  const skuId = randomUUID();
  const suffix = skuId.slice(0, 8).toUpperCase();
  const code = `SGO212-${label}-${suffix}`.slice(0, 60);
  sql(`
    INSERT INTO catalog.categories (id, name, slug)
      VALUES (${lit(categoryId)}, ${lit(`SGO2-12 ${label}`)}, ${lit(`sgo2-12-${label.toLowerCase()}-${suffix.toLowerCase()}`)});
    INSERT INTO catalog.products (id, category_id, name, slug, description)
      VALUES (${lit(productId)}, ${lit(categoryId)}, ${lit(`Producto SGO2-12 ${label}`)},
              ${lit(`producto-sgo2-12-${label.toLowerCase()}-${suffix.toLowerCase()}`)}, 'Fixture de validación SGO2-12');
    INSERT INTO catalog.skus (id, product_id, code, name)
      VALUES (${lit(skuId)}, ${lit(productId)}, ${lit(code)}, ${lit(`SKU SGO2-12 ${label}`)});
  `);
  return { id: skuId, code, productId, price };
}

/** Carga stock con un movimiento INBOUND real por la API (auditable, idempotente). */
export async function inbound(token, sku, locationId, quantity, tag = 'seed') {
  const res = await api('POST', '/inventory/movements', {
    token,
    idem: `sgo2-12-${tag}-${sku.id}-${locationId}-${randomUUID()}`,
    body: { skuId: sku.code, locationId, type: 'INBOUND', quantity, reason: `SGO2-12 fixture ${tag}` },
  });
  if (!res.ok) throw new InfraError(`INBOUND ${sku.code}@${locationId} falló: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body;
}

/** Saldo real en Postgres por ubicación: { [locationId]: {physical, reserved} }. */
export function dbBalances(skuId) {
  const rows = sql(`SELECT location_id, physical, reserved FROM inventory.inventory_balances WHERE sku_id = ${lit(skuId)} ORDER BY location_id;`);
  return Object.fromEntries(rows.map((r) => [r.location_id, { physical: Number(r.physical), reserved: Number(r.reserved) }]));
}

export function dbTotals(skuId) {
  const [row] = sql(`SELECT COALESCE(SUM(physical),0) AS physical, COALESCE(SUM(reserved),0) AS reserved,
                            COALESCE(MIN(physical - reserved), 0) AS min_available,
                            COALESCE(MIN(reserved), 0) AS min_reserved
                     FROM inventory.inventory_balances WHERE sku_id = ${lit(skuId)};`);
  return {
    physical: Number(row.physical),
    reserved: Number(row.reserved),
    minAvailable: Number(row.min_available),
    minReserved: Number(row.min_reserved),
  };
}

export async function reserve(token, sku, quantity, tag = 'r') {
  return api('POST', '/reservations', {
    token,
    idem: `sgo2-12-${tag}-${randomUUID()}`,
    body: { items: [{ skuId: sku.code, quantity }] },
  });
}

/**
 * Orden + envío GUIDE_PENDING idénticos a los que crea el handler de
 * facturación al certificar (invoice-generation.handler.ts), sin encolar el
 * job: el despacho lo dispara después la API real (`POST /shipments/:id/retry`).
 */
export function createDispatchableOrder(sku, quantity, reservationId, clientUserId) {
  const orderId = randomUUID();
  const orderItemId = randomUUID();
  const shipmentId = randomUUID();
  sql(`
    INSERT INTO orders.orders (id, order_number, customer_id, channel, reservation_id, total_amount, status)
      VALUES (${lit(orderId)}, ${lit(`SGO212-E7-${orderId.slice(0, 8).toUpperCase()}`)}, ${lit(clientUserId)}, 'WEB',
              ${lit(reservationId)}, ${quantity * 100}, 'CONFIRMED');
    INSERT INTO orders.order_items (id, order_id, sku_id, sku, product_name, quantity, unit_price_amount, subtotal_amount)
      VALUES (${lit(orderItemId)}, ${lit(orderId)}, ${lit(sku.id)}, ${lit(sku.code)}, 'Producto SGO2-12 E7', ${quantity}, 100.00, ${quantity * 100}.00);
    INSERT INTO orders.order_deliveries (order_id, method, recipient_name, phone, address_line, city, department)
      VALUES (${lit(orderId)}, 'HOME_DELIVERY', 'Cliente SGO2-12', '50255550000', 'Diagonal 6 10-01', 'Guatemala', 'GUATEMALA');
    INSERT INTO logistics.shipments (id, order_id, origin_location_id, method, status, recipient_name, shipping_address, phone, metadata)
      VALUES (${lit(shipmentId)}, ${lit(orderId)}, 'DC-01', 'DELIVERY', 'GUIDE_PENDING', 'Cliente SGO2-12',
              'Diagonal 6 10-01, Guatemala, GUATEMALA', '50255550000', '{"triggeredBy":"SGO2-12-E7"}');
    INSERT INTO logistics.shipment_items (shipment_id, order_item_id, sku_id, sku_code, quantity)
      VALUES (${lit(shipmentId)}, ${lit(orderItemId)}, ${lit(sku.id)}, ${lit(sku.code)}, ${quantity});
  `);
  return { orderId, shipmentId };
}

// ---------------------------------------------------------------- reporting

export class Report {
  constructor(name, meta = {}) {
    this.name = name;
    this.startedAt = new Date().toISOString();
    this.meta = { baseUrl: BASE_URL, ...meta };
    this.scenarios = [];
  }

  /** `deferred`: no se imprime ni se agrega todavía (se agrega con `attach`). */
  scenario(id, title, extra = {}, { deferred = false } = {}) {
    const sc = { id, title, ...extra, checks: [], notes: [], startedAt: new Date().toISOString() };
    if (!deferred) {
      this.scenarios.push(sc);
      console.log(`\n━━ ${id} · ${title}`);
    }
    return {
      raw: sc,
      /** kind: 'invariant' (debe pasar) | 'known-issue' (reproduce un bug conocido) | 'info' */
      check: (name, pass, { expected, actual, kind = 'invariant', ref } = {}) => {
        sc.checks.push({ name, pass: Boolean(pass), kind, expected, actual, ref });
        const icon = pass ? '✔' : kind === 'info' ? 'ℹ' : '✘';
        const tag = kind === 'known-issue' ? ` [known issue ${ref ?? ''}]` : '';
        const detail = pass ? '' : `  (esperado: ${fmt(expected)} · real: ${fmt(actual)})`;
        console.log(`   ${icon} ${name}${tag}${detail}`);
        return Boolean(pass);
      },
      note: (text) => {
        sc.notes.push(text);
        console.log(`   · ${text}`);
      },
      error: (error) => {
        sc.error = error instanceof Error ? error.message : String(error);
        console.log(`   ⚠ error de ejecución: ${sc.error}`);
      },
    };
  }

  write(summary) {
    this.finishedAt = new Date().toISOString();
    mkdirSync(EVIDENCE_DIR, { recursive: true });
    const stamp = runId();
    const payload = {
      report: this.name,
      startedAt: this.startedAt,
      finishedAt: this.finishedAt,
      meta: this.meta,
      summary,
      scenarios: this.scenarios,
    };
    const json = JSON.stringify(payload, null, 2);
    const txt = renderText(payload);
    const files = [
      path.join(EVIDENCE_DIR, `${this.name}-${stamp}.json`),
      path.join(EVIDENCE_DIR, `${this.name}-${stamp}.txt`),
      path.join(EVIDENCE_DIR, `${this.name}-latest.json`),
      path.join(EVIDENCE_DIR, `${this.name}-latest.txt`),
    ];
    writeFileSync(files[0], json);
    writeFileSync(files[1], txt);
    writeFileSync(files[2], json);
    writeFileSync(files[3], txt);
    return files.map((f) => path.relative(FASE2_DIR, f));
  }
}

function fmt(value) {
  if (value === undefined) return '—';
  return typeof value === 'string' ? value : JSON.stringify(value);
}

function renderText(payload) {
  const lines = [];
  lines.push(`${payload.report}`);
  lines.push(`inicio: ${payload.startedAt}  fin: ${payload.finishedAt}`);
  lines.push(`base: ${payload.meta.baseUrl}`);
  lines.push('');
  lines.push(`RESUMEN: ${payload.summary.headline}`);
  lines.push(`código de salida: ${payload.summary.exitCode} (${payload.summary.exitMeaning})`);
  lines.push('');
  for (const sc of payload.scenarios) {
    lines.push(`== ${sc.id} · ${sc.title}${sc.owner ? `  [dueño: ${sc.owner}]` : ''}`);
    if (sc.ref) lines.push(`   referencia: ${sc.ref}`);
    for (const c of sc.checks) {
      const mark = c.kind === 'latent' ? 'LATENT'
        : c.pass ? 'PASS'
          : c.kind === 'known-issue' ? 'KNOWN-ISSUE'
            : c.kind === 'info' ? 'INFO' : 'FAIL';
      lines.push(`   [${mark}] ${c.name}${c.ref ? ` (${c.ref})` : ''}`);
      if (!c.pass) lines.push(`          esperado: ${fmt(c.expected)} | real: ${fmt(c.actual)}`);
    }
    for (const n of sc.notes) lines.push(`   nota: ${n}`);
    if (sc.error) lines.push(`   ERROR: ${sc.error}`);
    lines.push('');
  }
  return lines.join('\n');
}
