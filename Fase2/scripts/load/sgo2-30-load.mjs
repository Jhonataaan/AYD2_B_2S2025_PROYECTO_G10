import { randomUUID } from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { api, compose, lit, login, sql, USERS, BASE_URL } from '../lib/sgo2-harness.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const FASE2_DIR = path.resolve(SCRIPT_DIR, '..', '..');
const REPORT_DIR = path.join(FASE2_DIR, 'docs', 'fase2', 'evidencia', 'sgo2-30');
const API_ROOT = BASE_URL.replace(/\/$/, '');
const PASSWORD = process.env.SGO_SEED_PASSWORD ?? '123456';
const CLIENT_COUNT = Number(process.env.SGO2_LOAD_CLIENTS ?? 200);
const RAMP_MS = Number(process.env.SGO2_LOAD_RAMP_MS ?? 0);
const RUN_ID = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14) + randomUUID().slice(0, 6);
const LOCATION_ID = process.env.SGO2_LOAD_LOCATION ?? 'STORE-01';
const HISTORY = [];
const failures = [];
const orderEvidence = [];
const runStartedAt = new Date();

if (process.env.SGO2_LOAD_TEST_CONFIRM !== 'YES') {
  console.error('Prueba detenida: define SGO2_LOAD_TEST_CONFIRM=YES. Se crearán cuentas de prueba y órdenes en la base local.');
  process.exit(2);
}
if (!['localhost', '127.0.0.1'].includes(new URL(API_ROOT).hostname)) {
  console.error('Prueba detenida: SGO2-30 solo permite ejecutarse contra localhost o 127.0.0.1.');
  process.exit(2);
}
if (CLIENT_COUNT !== 200) {
  console.error('Prueba detenida: SGO2-30 requiere exactamente 200 clientes para validar la carga 8x.');
  process.exit(2);
}

function track(phase, endpoint, durationMs, status, ok) {
  HISTORY.push({ phase, endpoint, durationMs, status, ok });
}

async function request(phase, endpoint, method, route, { token, body, idempotencyKey, correlationId, allowStatuses = [] } = {}) {
  const startedAt = performance.now();
  const headers = {
    ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    ...(token ? { authorization: `Bearer ${token}` } : {}),
    ...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {}),
    ...(correlationId ? { 'x-correlation-id': correlationId } : {}),
  };
  let response;
  try {
    response = await fetch(`${API_ROOT}${route}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(Number(process.env.SGO2_LOAD_REQUEST_TIMEOUT_MS ?? 20000)),
    });
    const raw = await response.text();
    let data = null;
    try { data = raw ? JSON.parse(raw) : null; } catch { data = raw; }
    const ok = response.ok || allowStatuses.includes(response.status);
    track(phase, endpoint, performance.now() - startedAt, response.status, ok);
    return { ok, status: response.status, data };
  } catch (error) {
    track(phase, endpoint, performance.now() - startedAt, 'NETWORK_ERROR', false);
    throw error;
  }
}

function requireOk(result, step) {
  if (!result.ok) {
    throw new Error(`${step}: HTTP ${result.status} ${JSON.stringify(result.data).slice(0, 500)}`);
  }
  return result.data;
}

function percentile(values, p) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return Number(sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)].toFixed(1));
}

function summarizeSamples(samples) {
  if (!samples.length) return { count: 0, p50Ms: null, p95Ms: null, p99Ms: null, maxMs: null };
  const values = samples.map((item) => item.durationMs);
  return {
    count: values.length,
    p50Ms: percentile(values, 0.5),
    p95Ms: percentile(values, 0.95),
    p99Ms: percentile(values, 0.99),
    maxMs: Number(Math.max(...values).toFixed(1)),
  };
}

function snapshot(phase, startedAt, extra = {}) {
  const current = HISTORY.filter((item) => item.phase === phase);
  const endpoints = Object.fromEntries([...new Set(current.map((item) => item.endpoint))].map((endpoint) => [
    endpoint,
    summarizeSamples(current.filter((item) => item.endpoint === endpoint)),
  ]));
  const elapsedSeconds = (performance.now() - startedAt) / 1000;
  const errorCount = current.filter((item) => !item.ok).length;
  return {
    phase,
    elapsedSeconds: Number(elapsedSeconds.toFixed(2)),
    requests: current.length,
    requestsPerSecond: Number((current.length / Math.max(elapsedSeconds, 0.001)).toFixed(2)),
    failedRequests: errorCount,
    requestErrorRate: Number((errorCount / Math.max(current.length, 1)).toFixed(4)),
    endpoints,
    ...extra,
  };
}

function makeSku(label, amount = '100.00') {
  const suffix = randomUUID().replaceAll('-', '').slice(0, 8).toUpperCase();
  const categoryId = sql(`
    SELECT id FROM catalog.categories WHERE slug = 'tecnologia' LIMIT 1;
  `)[0]?.id;
  if (!categoryId) {
    throw new Error(
      'No existe la categoría semilla tecnologia para los fixtures de carga.',
    );
  }
  const productId = randomUUID();
  const skuId = randomUUID();
  const slug = `sgo230-${label}-${suffix.toLowerCase()}`;
  const code = `SGO230-${label}-${suffix}`.slice(0, 60);
  sql(`
    INSERT INTO catalog.products (id, category_id, name, slug, description)
      VALUES (${lit(productId)}, ${lit(categoryId)}, ${lit(`Fixture SGO2-30 ${label}`)}, ${lit(slug)}, 'Fixture aislado de carga SGO2-30');
    INSERT INTO catalog.skus (id, product_id, code, name)
      VALUES (${lit(skuId)}, ${lit(productId)}, ${lit(code)}, ${lit(`SKU SGO2-30 ${label}`)});
    INSERT INTO catalog.product_prices (id, sku_id, amount, currency, is_current)
      VALUES (${lit(randomUUID())}, ${lit(skuId)}, ${amount}, 'GTQ', true);
  `);
  return { id: skuId, code, productId, slug };
}

function archiveLoadFixtures(skus) {
  const skuIds = skus.map((sku) => lit(sku.id)).join(', ');
  const productIds = skus.map((sku) => lit(sku.productId)).join(', ');
  sql(`
    UPDATE catalog.skus SET active = false WHERE id IN (${skuIds});
    UPDATE catalog.products SET active = false WHERE id IN (${productIds});
  `);
}

function createClients(count) {
  const prefix = `sgo230-${RUN_ID}-`;
  const rows = sql(`
    BEGIN;
    INSERT INTO identity.users (email, identifier, password_hash, full_name, channel, is_active)
    SELECT ${lit(prefix)} || g.n::text || '@example.com', NULL, source.password_hash,
           'Cliente de carga SGO2-30 ' || g.n::text, 'WEB', true
      FROM identity.users source CROSS JOIN generate_series(1, ${count}) AS g(n)
     WHERE source.email = ${lit(USERS.client)};
    INSERT INTO identity.user_roles (user_id, role_id)
    SELECT id, 'CLIENT' FROM identity.users WHERE email LIKE ${lit(prefix + '%')};
    INSERT INTO identity.customers (user_id, nit, phone, address)
    SELECT id, 'CF', '+50255550000', 'Fixture SGO2-30, Ciudad de Guatemala'
      FROM identity.users WHERE email LIKE ${lit(prefix + '%')};
    SELECT id, email FROM identity.users WHERE email LIKE ${lit(prefix + '%')} ORDER BY email;
    COMMIT;
  `);
  if (rows.length !== count) throw new Error(`Se esperaban ${count} clientes de prueba, pero se crearon ${rows.length}; comprueba que exista ${USERS.client}.`);
  return rows.map((row, index) => ({ id: row.id, email: row.email, number: index + 1 }));
}

async function addStock(adminToken, sku, quantity, suffix) {
  const result = await api('POST', '/inventory/movements', {
    token: adminToken,
    idem: `sgo230-${RUN_ID}-${suffix}-${randomUUID()}`,
    body: { skuId: sku.code, locationId: LOCATION_ID, type: 'INBOUND', quantity, reason: `Fixture aislado SGO2-30 ${suffix}` },
  });
  if (!result.ok) throw new Error(`No se pudo cargar stock para ${sku.code}: HTTP ${result.status} ${JSON.stringify(result.body)}`);
}

async function flow(phase, client, sku, { payment = true, allowStockConflict = false, index = 0 } = {}) {
  const operationId = `${RUN_ID}-${phase}-${client.number}-${randomUUID().slice(0, 8)}`;
  const correlationId = randomUUID();
  const result = { client: client.email, correlationId, orderId: null, paymentStatus: null, completed: false };
  const mark = (endpoint, method, route, options = {}) => request(phase, endpoint, method, route, { ...options, correlationId });
  try {
    const token = client.accessToken;
    requireOk(await mark('authSession', 'GET', '/auth/me', { token }), 'validación de sesión');
    requireOk(await mark('catalog', 'GET', `/products/${encodeURIComponent(sku.slug)}`, { token }), 'catalog');
    requireOk(await mark('cart', 'GET', '/carts/current', { token }), 'carrito');
    requireOk(await mark('cart', 'POST', '/carts/current/items', { token, body: { skuCode: sku.code, quantity: 1 } }), 'agregar al carrito');
    const checkout = await mark('checkout', 'POST', '/checkouts', {
      token,
      idempotencyKey: `sgo230-checkout-${operationId}`,
      allowStatuses: allowStockConflict ? [409, 422] : [],
      body: {
        delivery: {
          method: 'HOME_DELIVERY',
          recipientName: `Cliente SGO2-30 ${client.number}`,
          phone: '+50255550000',
          addressLine: 'Avenida Las Americas 1-00',
          city: 'Guatemala',
          department: 'Guatemala',
        },
      },
    });
    if (allowStockConflict && [409, 422].includes(checkout.status)) {
      return { ...result, stockConflict: true, checkoutStatus: checkout.status };
    }
    const checkoutData = requireOk(checkout, 'checkout');
    result.orderId = checkoutData.order?.id;
    if (!result.orderId) throw new Error('checkout no devolvió order.id');
    if (!payment) return { ...result, reserved: true };

    const paymentData = requireOk(await mark('payment', 'POST', `/orders/${result.orderId}/payments`, {
      token,
      idempotencyKey: `sgo230-payment-${operationId}`,
      body: { method: 'CARD', paymentToken: 'tok_demo_visa' },
    }), 'pago');
    result.paymentStatus = paymentData.status;
    const statusData = requireOk(await mark('orderStatus', 'GET', `/orders/${result.orderId}/status`, { token }), 'consulta estado');
    const paymentsData = requireOk(await mark('orderPayments', 'GET', `/orders/${result.orderId}/payments`, { token }), 'consulta pagos');
    const approved = Array.isArray(paymentsData) ? paymentsData.filter((item) => item.status === 'APPROVED') : [];
    result.completed = paymentData.status === 'APPROVED';
    result.orderStatus = statusData.status ?? statusData.order?.status ?? null;
    result.approvedCharges = approved.length;
    result.duplicateCharge = approved.length > 1;
    if (index < 10) orderEvidence.push({ phase, orderId: result.orderId, correlationId, status: result.orderStatus, paymentStatus: result.paymentStatus, approvedCharges: result.approvedCharges });
    return result;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    failures.push({ phase, client: client.email, correlationId, orderId: result.orderId, error: detail });
    return { ...result, failed: true, error: detail };
  }
}

function startResourceSampler() {
  const proc = spawn('docker', ['stats', '--format', '{{.Name}}|{{.CPUPerc}}|{{.MemUsage}}'], { stdio: ['ignore', 'pipe', 'ignore'] });
  let buffer = '';
  const samples = [];
  proc.stdout.setEncoding('utf8');
  proc.stdout.on('data', (chunk) => {
    buffer += chunk;
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      const [container, cpu, memory] = line.split('|');
      if (container && cpu && memory) samples.push({ container, cpu, memory, at: new Date().toISOString() });
    }
  });
  return {
    stop: async () => {
      proc.kill();
      await new Promise((resolve) => proc.once('exit', resolve));
      return samples;
    },
  };
}

async function runPhase(phase, clients, sku, options = {}) {
  const startedAt = performance.now();
  const sampler = startResourceSampler();
  const results = await Promise.all(clients.map(async (client, index) => {
    if (RAMP_MS > 0 && clients.length > 1) await sleep((RAMP_MS * index) / clients.length);
    return flow(phase, client, sku, { ...options, index });
  }));
  const resourceSamples = await sampler.stop();
  const report = snapshot(phase, startedAt, {
    virtualClients: clients.length,
    rampUpMs: RAMP_MS,
    completedOrders: results.filter((item) => item.completed).length,
    reservedOrders: results.filter((item) => item.reserved).length,
    stockConflicts: results.filter((item) => item.stockConflict).length,
    flowFailures: results.filter((item) => item.failed).length,
    duplicateApprovedCharges: results.filter((item) => item.duplicateCharge).length,
    sampleFailures: results.filter((item) => item.failed).slice(0, 3).map((item) => item.error),
    resources: summarizeResources(resourceSamples),
  });
  console.log(`${phase}: ${report.virtualClients} clientes, ${report.completedOrders} órdenes pagadas, ${report.failedRequests} errores HTTP, p95 checkout ${report.endpoints.checkout?.p95Ms ?? 'n/a'} ms${report.sampleFailures.length ? `; muestra=${report.sampleFailures[0]}` : ''}`);
  return { ...report, results };
}

function summarizeResources(samples) {
  const byContainer = {};
  for (const sample of samples) {
    const name = sample.container.toLowerCase();
    const key = /postgres/.test(name) ? 'postgres' : /api-2/.test(name) ? 'api-2' : /api/.test(name) ? 'api' : /worker/.test(name) ? 'worker' : /nginx/.test(name) ? 'nginx' : null;
    if (!key) continue;
    const cpuPercent = Number.parseFloat(sample.cpu);
    const memory = Number.parseFloat(sample.memory);
    const memoryUnit = sample.memory.match(/\/(?:\s*)([\d.]+)(KiB|MiB|GiB|KB|MB|GB)/i);
    const memoryUsed = sample.memory.match(/^\s*([\d.]+)(KiB|MiB|GiB|KB|MB|GB)/i);
    if (!byContainer[key]) byContainer[key] = { samples: 0, maxCpuPercent: 0, peakMemory: null };
    const entry = byContainer[key];
    entry.samples += 1;
    if (Number.isFinite(cpuPercent)) entry.maxCpuPercent = Math.max(entry.maxCpuPercent, cpuPercent);
    if (memoryUsed) {
      const value = Number.parseFloat(memoryUsed[1]);
      if (!entry.peakMemory || value > entry.peakMemory.value) entry.peakMemory = { value, unit: memoryUsed[2], limit: memoryUnit?.[1] ? `${memoryUnit[1]}${memoryUnit[2]}` : null };
    }
  }
  return byContainer;
}

async function dbMetrics(sku) {
  const [connections] = sql(`
    SELECT count(*)::int AS connections,
           count(*) FILTER (WHERE state = 'idle in transaction')::int AS idle_in_transaction
      FROM pg_stat_activity WHERE datname = current_database();
  `);
  const [outbox] = sql(`
    SELECT count(*) FILTER (WHERE status IN ('PENDING','PROCESSING','RETRY_SCHEDULED'))::int AS active,
           count(*) FILTER (WHERE status = 'DEAD_LETTER')::int AS dead_letter,
           COALESCE(max(attempt_count), 0)::int AS max_attempts,
           COALESCE(EXTRACT(EPOCH FROM (now() - min(created_at) FILTER (WHERE status IN ('PENDING','RETRY_SCHEDULED'))))::int, 0) AS oldest_pending_seconds
      FROM integration.outbox_jobs;
  `);
  const [stock] = sql(`SELECT COALESCE(sum(physical),0)::int AS physical, COALESCE(sum(reserved),0)::int AS reserved FROM inventory.inventory_balances WHERE sku_id = ${lit(sku.id)};`);
  return { connections: Number(connections.connections), idleInTransaction: Number(connections.idle_in_transaction), outbox: { active: Number(outbox.active), deadLetter: Number(outbox.dead_letter), maxAttempts: Number(outbox.max_attempts), oldestPendingSeconds: Number(outbox.oldest_pending_seconds) }, stock: { physical: Number(stock.physical), reserved: Number(stock.reserved), available: Number(stock.physical) - Number(stock.reserved) } };
}

async function waitForApiReplica(timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const containerId = compose(['ps', '-q', 'api-2']).trim();
      if (containerId) {
        const state = execFileSync('docker', ['inspect', '--format', '{{.State.Health.Status}}', containerId], { encoding: 'utf8', timeout: 5000 }).trim();
        if (state === 'healthy') return true;
      }
    } catch {}
    await sleep(2000);
  }
  return false;
}

function dockerHost() {
  try {
    const raw = execFileSync('docker', ['info', '--format', '{{.OperatingSystem}}|{{.NCPU}}|{{.MemTotal}}'], { encoding: 'utf8', timeout: 10000 }).trim();
    const [operatingSystem, cpuCount, totalMemoryBytes] = raw.split('|');
    return { operatingSystem, cpuCount: Number(cpuCount), totalMemoryGiB: Number((Number(totalMemoryBytes) / 1024 ** 3).toFixed(2)), nodeVersion: process.version };
  } catch {
    return { operatingSystem: os.platform(), cpuCount: os.cpus().length, totalMemoryGiB: Number((os.totalmem() / 1024 ** 3).toFixed(2)), nodeVersion: process.version };
  }
}

async function main() {
  const adminToken = await login(USERS.admin);
  const initialScenarioResponse = await api('GET', '/admin/payklik-simulator/scenario', { token: adminToken });
  const originalScenario = initialScenarioResponse.ok ? initialScenarioResponse.body : null;
  const clients = createClients(CLIENT_COUNT);
  const loginStartedAt = performance.now();
  for (const client of clients) {
    const result = requireOk(await request('login-preparacion', 'login', 'POST', '/auth/login', { body: { identifier: client.email, password: PASSWORD } }), `login de ${client.email}`);
    client.accessToken = result.accessToken;
  }
  const loginSetup = snapshot('login-preparacion', loginStartedAt, { concurrency: 1, note: 'Autenticación secuencial para no bloquear la prueba de checkout con el costo de hash de contraseñas.' });
  const throughputSku = makeSku('checkout');
  const competitionSku = makeSku('stock');
  await addStock(adminToken, throughputSku, 400, 'checkout-stock');
  await addStock(adminToken, competitionSku, 10, 'competition-stock');
  console.log(`Fixtures SGO2-30 listos: ${clients.length} clientes, ${throughputSku.code} y ${competitionSku.code}.`);

  const reports = [];
  let api2Stopped = false;
  let scenarioChanged = false;
  let baselineDbSnapshot = null;
  let baselineReadyStatus = null;
  try {
    const baseline = await runPhase('baseline-25', clients.slice(0, 25), throughputSku);
    reports.push(baseline);
    baselineDbSnapshot = await dbMetrics(throughputSku);
    const baselineHealth = await request('preflight', 'readiness', 'GET', '/health/ready');
    baselineReadyStatus = baselineHealth.status;
    if (baseline.flowFailures > 0 || !baselineHealth.ok || baselineDbSnapshot.idleInTransaction > 0) {
      failures.push({ phase: 'preflight-8x', reason: 'Se detuvo la carga adicional porque el baseline tuvo fallas, la API no está lista o quedaron transacciones ociosas abiertas.', baselineFlowFailures: baseline.flowFailures, readinessStatus: baselineHealth.status, idleInTransaction: baselineDbSnapshot.idleInTransaction });
      console.log('Se detiene el estrés adicional para no agravar el stack; el reporte preservará el fallo detectado en el baseline.');
    } else {
      reports.push(await runPhase('carga-8x-200', clients, throughputSku));

      try {
        compose(['stop', 'api-2']);
        api2Stopped = true;
        reports.push(await runPhase('una-replica-api-25', clients.slice(25, 50), throughputSku));
      } catch (error) {
        failures.push({ phase: 'una-replica-api-25', error: String(error) });
      } finally {
        if (api2Stopped) {
          compose(['start', 'api-2']);
          if (!(await waitForApiReplica())) throw new Error('La réplica api-2 no volvió a estado healthy después de iniciarla.');
          api2Stopped = false;
        }
      }

      for (const [scenario, delayMs, count] of [['TIMEOUT_AFTER_PROCESSING', 1500, 5], ['TIMEOUT_BEFORE_PROCESSING', 6000, 5]]) {
        const configured = await api('PUT', '/admin/payklik-simulator/scenario', { token: adminToken, body: { scenario, delayMs } });
        if (!configured.ok) throw new Error(`No se pudo activar PayKlik ${scenario}: HTTP ${configured.status}`);
        scenarioChanged = true;
        reports.push(await runPhase(`payklik-${scenario.toLowerCase()}`, clients.slice(50, 50 + count), throughputSku));
        const restored = await api('PUT', '/admin/payklik-simulator/scenario', { token: adminToken, body: { scenario: 'SUCCESS' } });
        if (!restored.ok) throw new Error(`No se pudo restaurar PayKlik: HTTP ${restored.status}`);
        scenarioChanged = Boolean(originalScenario && originalScenario.scenario !== 'SUCCESS');
      }

      const stockBefore = await dbMetrics(competitionSku);
      const contention = await runPhase('contencion-100-clientes-10-unidades', clients.slice(0, 100), competitionSku, { payment: false, allowStockConflict: true });
      const stockAfter = await dbMetrics(competitionSku);
      contention.stockBefore = stockBefore.stock;
      contention.stockAfter = stockAfter.stock;
      contention.noSobreventa = contention.reservedOrders === 10 && contention.stockConflicts === 90 && stockAfter.stock.available >= 0 && stockAfter.stock.reserved === 10;
      reports.push(contention);
    }
  } finally {
    if (api2Stopped) {
      compose(['start', 'api-2']);
      if (!(await waitForApiReplica())) failures.push({ phase: 'cleanup', error: 'La réplica api-2 no volvió a estado healthy.' });
    }
    if (scenarioChanged && originalScenario) {
      const restoreScenario = await api('PUT', '/admin/payklik-simulator/scenario', { token: adminToken, body: {
        scenario: originalScenario.scenario ?? 'SUCCESS',
        ...(String(originalScenario.scenario).startsWith('TIMEOUT_') ? { delayMs: originalScenario.delayMs ?? 0 } : {}),
        ...(originalScenario.scenario === 'FAIL_FIRST_N' ? { failFirstN: originalScenario.failFirstN ?? 1 } : {}),
      } });
      if (!restoreScenario.ok) failures.push({ phase: 'cleanup', error: 'No se pudo restablecer el escenario original de PayKlik.' });
    }
    try {
      archiveLoadFixtures([throughputSku, competitionSku]);
    } catch (error) {
      failures.push({
        phase: 'cleanup',
        error: `No se pudieron archivar los productos temporales de carga: ${String(error)}`,
      });
    }
  }

  const metricsToken = adminToken;
  const [db, outboxResponse] = await Promise.all([
    dbMetrics(throughputSku),
    api('GET', '/admin/outbox/metrics', { token: metricsToken }),
  ]);
  const all = reports;
  const endpointStats = (phase, endpoint) => all.find((entry) => entry.phase === phase)?.endpoints?.[endpoint];
  const checks = {
    baselineFlowsHealthy: all.find((phase) => phase.phase === 'baseline-25')?.flowFailures === 0,
    checkoutP95Under5s: ['baseline-25', 'carga-8x-200'].every((phase) => (endpointStats(phase, 'checkout')?.p95Ms ?? Infinity) < 5000),
    orderStatusP95Under1s: ['baseline-25', 'carga-8x-200'].every((phase) => (endpointStats(phase, 'orderStatus')?.p95Ms ?? Infinity) < 1000),
    noDuplicateApprovedCharges: all.every((phase) => phase.duplicateApprovedCharges === 0),
    noStockOversell: all.find((phase) => phase.phase === 'contencion-100-clientes-10-unidades')?.noSobreventa === true,
    noIdleTransactions: db.idleInTransaction === 0,
    api2Restored: await waitForApiReplica(1000),
    orderCorrelationRecorded: orderEvidence.length > 0 && orderEvidence.every((entry) => Boolean(entry.orderId && entry.correlationId)),
  };
  const summary = {
    title: 'SGO2-30: carga 8x, observabilidad y fallas',
    runId: RUN_ID,
    startedAt: runStartedAt.toISOString(),
    finishedAt: new Date().toISOString(),
    durationSeconds: Number(((Date.now() - runStartedAt.getTime()) / 1000).toFixed(1)),
    config: { baseUrl: API_ROOT, baselineVUs: 25, loadVUs: clients.length, contentionClients: 100, contentionUnits: 10, clientSetupLogin: { concurrency: 1, ...loginSetup.endpoints }, throughputFixture: { skuCode: throughputSku.code, seededUnits: 400 }, contentionFixture: { skuCode: competitionSku.code, seededUnits: 10 }, rampUpMs: RAMP_MS, requestTimeoutMs: Number(process.env.SGO2_LOAD_REQUEST_TIMEOUT_MS ?? 20000), locationId: LOCATION_ID, passwordConfigured: true },
    host: dockerHost(),
    phases: reports.map(({ results, ...report }) => report),
    measurements: {
      postgresConnections: db.connections,
      postgresIdleInTransaction: db.idleInTransaction,
      baselineDatabase: baselineDbSnapshot ? { connections: baselineDbSnapshot.connections, idleInTransaction: baselineDbSnapshot.idleInTransaction } : null,
      baselineApiReadiness: baselineReadyStatus,
      outboxSql: db.outbox,
      outboxPanel: outboxResponse.ok ? outboxResponse.body : { unavailable: true, status: outboxResponse.status },
      circuitBreaker: { available: false, reason: 'No hay un componente/endpoint de circuit breaker en la implementación actual; se prueban los escenarios de PayKlik, pero no se reporta un estado que el sistema no expone.' },
      testStock: db.stock,
      correlationSamples: orderEvidence,
    },
    checks,
    failures: failures.slice(0, 100),
  };
  const passed = Object.values(checks).every(Boolean);
  summary.exitCode = passed ? 0 : 1;
  summary.headline = passed ? 'Se cumplieron los umbrales automatizados.' : 'Se detectaron umbrales incumplidos o métricas/condiciones no expuestas; revisar evidencia.';
  mkdirSync(REPORT_DIR, { recursive: true });
  const reportPath = path.join(REPORT_DIR, `sgo2-30-${RUN_ID}.json`);
  const latestPath = path.join(REPORT_DIR, 'sgo2-30-latest.json');
  const json = JSON.stringify(summary, null, 2);
  writeFileSync(reportPath, json);
  writeFileSync(latestPath, json);
  console.log(`Resultado SGO2-30: ${passed ? 'PASS' : 'REVISAR'}; reporte: ${path.relative(FASE2_DIR, reportPath)}`);
  console.log(`Umbrales: ${JSON.stringify(checks)}; Outbox=${outboxResponse.ok ? 'medido' : 'no disponible'}; circuit breaker=no expuesto`);
  process.exitCode = passed ? 0 : 1;
}

main().catch((error) => {
  console.error(`Falló la prueba SGO2-30: ${error instanceof Error ? error.stack : String(error)}`);
  process.exitCode = 1;
});
