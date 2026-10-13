#!/usr/bin/env node
/**
 * Prepara los fixtures aislados de una corrida de carga (SGO3-13 / SGO3-16).
 *
 * Uso:
 *   node Fase3/load/fixtures/prepare.mjs --users 25 --throughput-iterations 500 \
 *     [--quantity 1] [--contention-stock 10] [--price 100.00] \
 *     [--location STORE-01] [--category tecnologia] [--run-id <id>] \
 *     [--credit-users 25] [--credit-warmup 2] [--print-manifest]
 *
 * Crea, todo etiquetado con el run-id:
 *   1. Un cliente por VU, copiando dentro del SQL el hash de contraseña de un
 *      cliente existente (LOAD_USER_TEMPLATE_EMAIL); el hash nunca sale de la base.
 *   2. Dos productos/SKU con precio: throughput (stock = iteraciones × cantidad
 *      × 1.2) y contención (stock pequeño y conocido).
 *   3. El stock de ambos por la API real (POST /inventory/movements), con
 *      Idempotency-Key determinista: reintentarlo no duplica unidades.
 *   4. Con --credit-users > 0: un tercer SKU (warmup) y el calentamiento de los
 *      primeros N clientes (lib/warmup.mjs): --credit-warmup compras PayKlik
 *      pagadas cada uno, espera por SQL a que venta y pago lleguen al ERP
 *      y verificación de que todos son ELIGIBLE.
 *
 * El manifest se escribe antes de cada paso (lo planeado) y después (lo
 * creado). Si algo falla, se desactivan de inmediato los SKU/productos ya
 * creados (best-effort) y el manifest queda con status "failed" y lo necesario
 * para que cleanup.mjs complete la limpieza.
 *
 * Variables: las de la salvaguarda (TARGET_URL, LOAD_ALLOWED_HOSTS,
 * LOAD_TEST_CONFIRM, LOAD_TARGET_ENV), las de lib/db.mjs, y además:
 *   - LOAD_STOCK_IDENTIFIER: usuario con rol INVENTORY o ADMIN (por defecto inventario@megastore.com).
 *   - LOAD_STOCK_PASSWORD: su contraseña (obligatoria; nunca se imprime ni se guarda).
 *   - LOAD_USER_TEMPLATE_EMAIL: cliente activo cuyo hash se copia (por defecto cliente@megastore.com).
 *   - LOAD_RUNS_DIR: carpeta de manifests (por defecto Fase3/load/runs/, ignorada por Git).
 *   - LOAD_CLIENT_PASSWORD: contraseña de los clientes (la de la plantilla); obligatoria con --credit-users.
 *   - LOAD_WARMUP_TIMEOUT_S: espera máxima por tipo de job ERP del calentamiento (180).
 *
 * --print-manifest imprime el manifest al terminar (también si falla), en una
 * línea JSON entre marcadores y sin secretos (assertNoSecrets). Sirve en el Cloud
 * Run Job de staging, donde el manifest local se pierde con el contenedor.
 */
import { parseArgs } from 'node:util';
import { assertSafeTarget, GuardError } from './lib/guard.mjs';
import { createDb, DbError } from './lib/db.mjs';
import { createApi, ApiError } from './lib/api.mjs';
import { buildPlan, normalizeOptions, PlanError } from './lib/plan.mjs';
import { manifestExists, manifestPath, ManifestError, manifestPrintBlock, redact, writeManifest } from './lib/manifest.mjs';
import { handlePrepareFailure } from './lib/failure.mjs';
import { assertAllEligible, checkEligibility, waitErpSales, waitErpPayments, warmupCheckouts, WarmupError } from './lib/warmup.mjs';

const env = process.env;

function readOptions(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      'run-id': { type: 'string' },
      users: { type: 'string' },
      'throughput-iterations': { type: 'string' },
      quantity: { type: 'string' },
      'contention-stock': { type: 'string' },
      price: { type: 'string' },
      location: { type: 'string' },
      category: { type: 'string' },
      'credit-users': { type: 'string' },
      'credit-warmup': { type: 'string' },
      'print-manifest': { type: 'boolean' },
    },
    strict: true,
  });
  const params = normalizeOptions({
    runId: values['run-id'],
    users: values.users,
    throughputIterations: values['throughput-iterations'],
    quantityPerIteration: values.quantity,
    contentionStock: values['contention-stock'],
    price: values.price,
    location: values.location,
    categorySlug: values.category,
    creditUsers: values['credit-users'],
    creditWarmup: values['credit-warmup'],
  });
  return { params, printManifest: Boolean(values['print-manifest']) };
}

/** Comprobaciones previas: no se escribe nada si fallan. */
function preflight(db, params, plan, templateEmail) {
  const [checks] = db.query(`
    SELECT
      (SELECT count(*)::int FROM identity.users u
         JOIN identity.user_roles r ON r.user_id = u.id AND r.role_id = 'CLIENT'
        WHERE u.email = :'template_email' AND u.is_active) AS template_users,
      (SELECT count(*)::int FROM catalog.categories WHERE slug = :'category_slug') AS categories,
      (SELECT count(*)::int FROM inventory.locations WHERE id = :'location') AS locations,
      (SELECT count(*)::int FROM identity.users
        WHERE email IN (SELECT jsonb_array_elements_text(:'emails'::jsonb))) AS existing_users,
      (SELECT count(*)::int FROM catalog.skus
        WHERE code IN (SELECT jsonb_array_elements_text(:'codes'::jsonb))) AS existing_skus,
      (SELECT count(*)::int FROM catalog.products
        WHERE slug IN (SELECT jsonb_array_elements_text(:'slugs'::jsonb))) AS existing_products
  `, {
    template_email: templateEmail,
    category_slug: params.categorySlug,
    location: params.location,
    emails: plan.emails,
    codes: plan.skus.map((sku) => sku.code),
    slugs: plan.skus.map((sku) => sku.slug),
  });
  const problems = [];
  if (checks.template_users !== 1) problems.push(`no existe un cliente activo con rol CLIENT "${templateEmail}" (LOAD_USER_TEMPLATE_EMAIL)`);
  if (checks.categories !== 1) problems.push(`no existe la categoría "${params.categorySlug}"`);
  if (checks.locations !== 1) problems.push(`no existe la ubicación "${params.location}"`);
  if (checks.existing_users + checks.existing_skus + checks.existing_products > 0) {
    problems.push(`el run-id ${params.runId} ya tiene datos en la base (usuarios: ${checks.existing_users}, SKU: ${checks.existing_skus}, productos: ${checks.existing_products}); usa otro run-id o ejecuta cleanup`);
  }
  if (problems.length > 0) throw new PlanError(`Comprobación previa fallida: ${problems.join('; ')}.`);
}

function createUsers(db, plan, templateEmail) {
  // El hash se lee y se inserta dentro del mismo SQL: nunca viaja al proceso Node.
  db.exec(`
    INSERT INTO identity.users (email, password_hash, full_name, channel, is_active)
    SELECT e.email, src.password_hash, 'Cliente de carga ' || :'run_id' || ' #' || e.n, 'WEB', true
      FROM (SELECT password_hash FROM identity.users WHERE email = :'template_email' AND is_active) AS src
     CROSS JOIN jsonb_array_elements_text(:'emails'::jsonb) WITH ORDINALITY AS e(email, n);
    INSERT INTO identity.user_roles (user_id, role_id)
    SELECT id, 'CLIENT' FROM identity.users
     WHERE email IN (SELECT jsonb_array_elements_text(:'emails'::jsonb));
    INSERT INTO identity.customers (user_id, nit, phone, address)
    SELECT id, 'CF', '+50255550000', 'Fixture de carga ' || :'run_id'
      FROM identity.users
     WHERE email IN (SELECT jsonb_array_elements_text(:'emails'::jsonb));
  `, { run_id: plan.runId, template_email: templateEmail, emails: plan.emails });
  const rows = db.query(`
    SELECT u.id, u.email, c.id AS customer_id
      FROM identity.users u
      JOIN identity.customers c ON c.user_id = u.id
     WHERE u.email IN (SELECT jsonb_array_elements_text(:'emails'::jsonb))
     ORDER BY u.email
  `, { emails: plan.emails });
  if (rows.length !== plan.emails.length) {
    throw new PlanError(`Se esperaban ${plan.emails.length} clientes y se crearon ${rows.length}.`);
  }
  return rows.map((row) => ({ id: row.id, customerId: row.customer_id, email: row.email }));
}

function createSku(db, plan, sku, categorySlug) {
  db.exec(`
    INSERT INTO catalog.products (id, category_id, name, slug, description, active)
    SELECT :'product_id', c.id, :'name', :'slug',
           'Fixture de carga SGO3-13, corrida ' || :'run_id' || '. Se desactiva al terminar la corrida.', true
      FROM catalog.categories c WHERE c.slug = :'category_slug';
    INSERT INTO catalog.skus (id, product_id, code, name, attributes, active)
    VALUES (:'sku_id', :'product_id', :'code', :'name',
            jsonb_build_object('loadRunId', :'run_id', 'loadRole', :'role'), true);
    INSERT INTO catalog.product_prices (sku_id, amount, currency, is_current)
    VALUES (:'sku_id', :'price'::numeric, 'GTQ', true);
  `, {
    product_id: sku.productId,
    sku_id: sku.skuId,
    name: sku.name,
    slug: sku.slug,
    code: sku.code,
    role: sku.role,
    price: sku.price,
    run_id: plan.runId,
    category_slug: categorySlug,
  });
}

async function loadStock(api, token, sku) {
  const movement = await api.request('POST', '/inventory/movements', {
    token,
    idempotencyKey: sku.stockKey,
    correlationId: sku.stockKey,
    body: {
      skuId: sku.code,
      locationId: sku.location,
      type: 'INBOUND',
      quantity: sku.stock,
      reason: `Fixture de carga SGO3-13 ${sku.stockKey}`,
    },
  });
  return movement?.id ?? null;
}

function verifyStock(db, plan) {
  const rows = db.query(`
    SELECT s.code, b.location_id, b.physical, b.reserved
      FROM inventory.inventory_balances b
      JOIN catalog.skus s ON s.id = b.sku_id
     WHERE b.sku_id IN (SELECT jsonb_array_elements_text(:'sku_ids'::jsonb)::uuid)
  `, { sku_ids: plan.skus.map((sku) => sku.skuId) });
  for (const sku of plan.skus) {
    const row = rows.find((item) => item.code === sku.code && item.location_id === sku.location);
    if (!row || row.physical !== sku.stock || row.reserved !== 0) {
      throw new PlanError(`El saldo de ${sku.code} en ${sku.location} no es el esperado (${sku.stock} físicas, 0 reservadas).`);
    }
  }
  return rows;
}

async function main() {
  const { params, printManifest } = readOptions(process.argv.slice(2));
  const db = createDb(env);
  const target = assertSafeTarget(env, { extraHosts: db.dbHost ? [db.dbHost] : [] });
  const stockIdentifier = env.LOAD_STOCK_IDENTIFIER?.trim() || 'inventario@megastore.com';
  const stockPassword = env.LOAD_STOCK_PASSWORD;
  if (!stockPassword) throw new PlanError('Falta LOAD_STOCK_PASSWORD: contraseña del usuario de inventario que carga el stock por la API.');
  const templateEmail = env.LOAD_USER_TEMPLATE_EMAIL?.trim() || 'cliente@megastore.com';
  if (params.creditUsers > 0 && !env.LOAD_CLIENT_PASSWORD) {
    throw new PlanError('Falta LOAD_CLIENT_PASSWORD: el calentamiento de crédito inicia sesión con los clientes de la corrida.');
  }
  const warmupTimeoutSeconds = Number(env.LOAD_WARMUP_TIMEOUT_S || 180);
  if (!Number.isFinite(warmupTimeoutSeconds) || warmupTimeoutSeconds <= 0) {
    throw new PlanError('LOAD_WARMUP_TIMEOUT_S debe ser un número positivo de segundos.');
  }
  const secretValues = [stockPassword, env.LOAD_CLIENT_PASSWORD, env.DB_PASSWORD].filter(Boolean);

  if (manifestExists(params.runId, env)) {
    throw new PlanError(`Ya existe un manifest para ${params.runId} (${manifestPath(params.runId, env)}); usa otro run-id.`);
  }
  const plan = buildPlan(params);
  preflight(db, params, plan, templateEmail);

  let manifest = {
    schemaVersion: 1,
    runId: plan.runId,
    tag: plan.tag,
    status: 'preparing',
    createdAt: new Date().toISOString(),
    target: { hostname: target.hostname, targetEnv: target.targetEnv, apiBaseUrl: target.targetUrl },
    database: { mode: db.mode, describe: db.describe },
    parameters: { ...params, templateUserEmail: templateEmail, stockActor: stockIdentifier },
    planned: { userEmails: plan.emails, skus: plan.skus },
    created: { users: [], skus: [], stock: [] },
    steps: [],
  };
  const save = (changes = {}) => {
    manifest = writeManifest({ ...manifest, ...changes }, { env, secretValues });
  };
  const step = async (name, action) => {
    manifest.steps.push({ name, status: 'started', at: new Date().toISOString() });
    save();
    const result = await action();
    manifest.steps[manifest.steps.length - 1] = { name, status: 'done', at: new Date().toISOString() };
    save();
    return result;
  };

  save();
  console.log(`Corrida ${plan.runId}: manifest en ${manifestPath(plan.runId, env)}`);
  try {
    await step('users', () => {
      manifest.created.users = createUsers(db, plan, templateEmail);
    });
    console.log(`  clientes creados: ${manifest.created.users.length}`);

    for (const sku of plan.skus) {
      await step(`sku:${sku.role}`, () => {
        createSku(db, plan, sku, params.categorySlug);
        manifest.created.skus.push({ role: sku.role, productId: sku.productId, skuId: sku.skuId, code: sku.code, slug: sku.slug });
      });
    }
    console.log(`  SKU creados: ${manifest.created.skus.map((sku) => sku.code).join(', ')}`);

    const api = createApi(target.targetUrl);
    const token = await step('stock:login', () => api.login(stockIdentifier, stockPassword));
    for (const sku of plan.skus) {
      await step(`stock:${sku.role}`, async () => {
        const movementId = await loadStock(api, token, sku);
        manifest.created.stock.push({ role: sku.role, skuCode: sku.code, location: sku.location, quantity: sku.stock, idempotencyKey: sku.stockKey, movementId });
      });
    }
    const balances = await step('stock:verify', () => verifyStock(db, plan));
    save({ balances });
    console.log(`  stock: ${balances.map((row) => `${row.code}@${row.location_id}=${row.physical}`).join(', ')}`);

    if (plan.creditEmails.length > 0) {
      const warmupSku = plan.skus.find((sku) => sku.role === 'warmup');
      const throughputSku = plan.skus.find((sku) => sku.role === 'throughput');
      const common = { api, runId: plan.runId, emails: plan.creditEmails, password: env.LOAD_CLIENT_PASSWORD, quantity: params.quantityPerIteration };
      const log = (line) => console.log(line);
      console.log(`  calentamiento de ${plan.creditEmails.length} clientes de crédito (${params.creditWarmup} compras pagadas cada uno)`);
      const orderIds = await step('warmup:checkouts', () => warmupCheckouts({
        ...common, sku: warmupSku, location: params.location, checkoutsPerUser: params.creditWarmup, log,
      }));
      manifest.created.warmup = { creditUsers: plan.creditEmails.length, checkoutsPerUser: params.creditWarmup, orderIds };
      const erp = await step('warmup:erp', () => waitErpSales({ db, orderIds, timeoutMs: warmupTimeoutSeconds * 1000, log }));
      manifest.created.warmup.erpSales = erp;
      const erpPayments = await step('warmup:erp-payments', () => waitErpPayments({ db, orderIds, timeoutMs: warmupTimeoutSeconds * 1000, log }));
      manifest.created.warmup.erpPayments = erpPayments;
      // El endpoint evalúa el carrito: se usa el SKU que comprará la carga.
      const eligibility = await step('warmup:eligibility', () => checkEligibility({ ...common, sku: throughputSku }));
      manifest.created.warmup.eligibility = { checkedAt: new Date().toISOString(), byStatus: eligibility };
      save();
      assertAllEligible(eligibility, plan.creditEmails.length);
      console.log(`  elegibilidad: ${JSON.stringify(eligibility)}`);
    }
    save({ status: 'ready' });
    console.log(`Corrida ${plan.runId} lista.`);
  } catch (error) {
    console.error(`Manifest parcial: ${manifestPath(plan.runId, env)}`);
    // Desactiva best-effort lo creado, guarda el manifest "failed" y relanza el error original.
    handlePrepareFailure({ error, db, runId: plan.runId, steps: manifest.steps, secretValues, save });
  } finally {
    // Siempre, también si falló: así cleanup y run-profile pueden recuperarlo de los logs.
    if (printManifest) console.log(manifestPrintBlock(manifest, secretValues));
  }
}

main().catch((error) => {
  const known = [GuardError, DbError, ApiError, PlanError, ManifestError, WarmupError].some((type) => error instanceof type);
  const secrets = [env.LOAD_STOCK_PASSWORD, env.LOAD_CLIENT_PASSWORD, env.DB_PASSWORD].filter(Boolean);
  console.error(redact(known ? error.message : error.stack, secrets));
  process.exitCode = 1;
});
