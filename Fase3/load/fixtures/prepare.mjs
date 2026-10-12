#!/usr/bin/env node
/**
 * Prepara los fixtures aislados de una corrida de carga (SGO3-13 / SGO3-16).
 *
 * Uso:
 *   node Fase3/load/fixtures/prepare.mjs --users 25 --throughput-iterations 500 \
 *     [--quantity 1] [--contention-stock 10] [--price 100.00] \
 *     [--location STORE-01] [--category tecnologia] [--run-id <id>]
 *
 * Crea, todo etiquetado con el run-id:
 *   1. Un cliente por VU, copiando dentro del SQL el hash de contraseña de un
 *      cliente existente (LOAD_USER_TEMPLATE_EMAIL); el hash nunca sale de la base.
 *   2. Dos productos/SKU con precio: throughput (stock = iteraciones × cantidad
 *      × 1.2) y contención (stock pequeño y conocido).
 *   3. El stock de ambos por la API real (POST /inventory/movements), con
 *      Idempotency-Key determinista: reintentarlo no duplica unidades.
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
 */
import { parseArgs } from 'node:util';
import { assertSafeTarget, GuardError } from './lib/guard.mjs';
import { createDb, DbError } from './lib/db.mjs';
import { createApi, ApiError } from './lib/api.mjs';
import { buildPlan, normalizeOptions, PlanError } from './lib/plan.mjs';
import { manifestExists, manifestPath, ManifestError, redact, writeManifest } from './lib/manifest.mjs';
import { deactivateRunFixtures } from './lib/cleanup-core.mjs';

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
    },
    strict: true,
  });
  return normalizeOptions({
    runId: values['run-id'],
    users: values.users,
    throughputIterations: values['throughput-iterations'],
    quantityPerIteration: values.quantity,
    contentionStock: values['contention-stock'],
    price: values.price,
    location: values.location,
    categorySlug: values.category,
  });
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
  const params = readOptions(process.argv.slice(2));
  const db = createDb(env);
  const target = assertSafeTarget(env, { extraHosts: db.dbHost ? [db.dbHost] : [] });
  const stockIdentifier = env.LOAD_STOCK_IDENTIFIER?.trim() || 'inventario@megastore.com';
  const stockPassword = env.LOAD_STOCK_PASSWORD;
  if (!stockPassword) throw new PlanError('Falta LOAD_STOCK_PASSWORD: contraseña del usuario de inventario que carga el stock por la API.');
  const templateEmail = env.LOAD_USER_TEMPLATE_EMAIL?.trim() || 'cliente@megastore.com';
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
    save({ status: 'ready', balances });
    console.log(`  stock: ${balances.map((row) => `${row.code}@${row.location_id}=${row.physical}`).join(', ')}`);
    console.log(`Corrida ${plan.runId} lista.`);
  } catch (error) {
    const failed = manifest.steps.at(-1);
    if (failed?.status === 'started') failed.status = 'failed';
    const message = redact(error.message, secretValues);
    // Best-effort: que los productos de una corrida fallida no queden visibles.
    // Si esto también falla, se registra y se sigue: el error que se propaga es el original.
    let failureCleanup;
    try {
      failureCleanup = deactivateRunFixtures(db, plan.runId);
      console.error(`  SKU desactivados tras el fallo: ${failureCleanup.skus.deactivated}; productos: ${failureCleanup.products.deactivated}`);
    } catch (cleanupError) {
      failureCleanup = { error: redact(cleanupError.message, secretValues) };
      console.error(`  No se pudieron desactivar los SKU tras el fallo: ${failureCleanup.error}`);
    }
    try {
      save({ status: 'failed', error: { step: failed?.name ?? null, message }, failureCleanup });
    } catch {
      // Si el mensaje aún no pasara la revisión, se guarda sin él: lo importante es lo creado.
      save({ status: 'failed', error: { step: failed?.name ?? null, message: '[omitido: el mensaje no pasó la revisión de secretos]' }, failureCleanup: { omitted: true } });
    }
    console.error(`Corrida ${plan.runId} falló en "${failed?.name}". Manifest parcial: ${manifestPath(plan.runId, env)}`);
    console.error(`Para deshacer lo creado: node Fase3/load/fixtures/cleanup.mjs --run-id ${plan.runId}`);
    throw error;
  }
}

main().catch((error) => {
  const known = [GuardError, DbError, ApiError, PlanError, ManifestError].some((type) => error instanceof type);
  const secrets = [env.LOAD_STOCK_PASSWORD, env.LOAD_CLIENT_PASSWORD, env.DB_PASSWORD].filter(Boolean);
  console.error(redact(known ? error.message : error.stack, secrets));
  process.exitCode = 1;
});
