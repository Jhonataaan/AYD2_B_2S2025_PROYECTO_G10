/**
 * Plan de fixtures de una corrida de carga: funciones puras, sin red ni base.
 *
 * Todo identificador se deriva del run-id para que la limpieza filtre por
 * valores exactos (listas de ids, emails y códigos), nunca por patrones:
 *   - usuarios:  load-<runId>-u00001@example.com
 *   - productos: slug load-<runId>-<rol>, código de SKU LOAD-<RUNID>-<ROL>
 *                (roles: throughput, contention y, si hay clientes de crédito, warmup)
 *   - stock:     Idempotency-Key y X-Correlation-Id load-<runId>-stock-<rol>
 */
import { randomBytes, randomUUID } from 'node:crypto';

// Solo minúsculas y dígitos: el run-id entra en emails, slugs y códigos, y al
// no tener guiones ningún run-id es prefijo de otro dentro de un identificador.
export const RUN_ID_PATTERN = /^[a-z0-9]{6,24}$/;
// Límite de monto por orden de la política de crédito v1 (CREDIT_MAX_AMOUNT_MINOR, Q50,000).
export const CREDIT_AMOUNT_LIMIT = 50000;
export const STOCK_SAFETY_FACTOR = 1.2;
export const MAX_USERS = 5000;
export const MAX_WARMUP_CHECKOUTS = 10;
// Todos los roles posibles; cleanup-core los usa como criterio exacto de slugs.
export const SKU_ROLES = Object.freeze(['throughput', 'contention', 'warmup']);

export class PlanError extends Error {
  constructor(message) {
    super(message);
    this.name = 'PlanError';
  }
}

/** Run-id nuevo: fecha UTC (aaaammddhhmmss) + 4 hex aleatorios. */
export function makeRunId(now = new Date()) {
  const stamp = now.toISOString().replace(/[-:T]/g, '').slice(0, 14);
  return `${stamp}${randomBytes(2).toString('hex')}`;
}

export function assertRunId(runId) {
  if (!RUN_ID_PATTERN.test(String(runId ?? ''))) {
    throw new PlanError(`run-id inválido "${runId}": usa de 6 a 24 caracteres en minúsculas y dígitos, sin guiones.`);
  }
  return runId;
}

/** Stock del SKU de throughput: iteraciones × cantidad × 1.2, redondeado hacia arriba. */
export function throughputStock(iterations, quantityPerIteration) {
  return Math.ceil(iterations * quantityPerIteration * STOCK_SAFETY_FACTOR);
}

/**
 * Stock del SKU de calentamiento: cada checkout de calentamiento queda sin pagar
 * y retiene su unidad (reserva CONSUMED) indefinidamente.
 */
export function warmupStock(creditUsers, checkoutsPerUser, quantityPerIteration) {
  if (creditUsers === 0) return 0;
  return Math.ceil(creditUsers * checkoutsPerUser * quantityPerIteration * STOCK_SAFETY_FACTOR);
}

function nonNegativeInt(name, value, max) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 0 || number > max) {
    throw new PlanError(`${name} debe ser un entero entre 0 y ${max} (recibido: ${value}).`);
  }
  return number;
}

function positiveInt(name, value, { max = Number.MAX_SAFE_INTEGER } = {}) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1 || number > max) {
    throw new PlanError(`${name} debe ser un entero entre 1 y ${max} (recibido: ${value}).`);
  }
  return number;
}

/** Valida las opciones de entrada y devuelve parámetros normalizados. */
export function normalizeOptions(options) {
  const runId = assertRunId(options.runId ?? makeRunId());
  const users = positiveInt('--users', options.users, { max: MAX_USERS });
  const throughputIterations = positiveInt('--throughput-iterations', options.throughputIterations);
  const quantityPerIteration = positiveInt('--quantity', options.quantityPerIteration ?? 1, { max: 100 });
  const contentionStock = positiveInt('--contention-stock', options.contentionStock ?? 10);
  const creditUsers = nonNegativeInt('--credit-users', options.creditUsers ?? 0, users);
  const creditWarmup = positiveInt('--credit-warmup', options.creditWarmup ?? 2, { max: MAX_WARMUP_CHECKOUTS });
  const priceText = String(options.price ?? '100.00');
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(priceText)) {
    throw new PlanError(`--price debe ser un monto positivo con hasta dos decimales (recibido: ${priceText}).`);
  }
  const price = Number(priceText);
  if (price <= 0 || price * quantityPerIteration >= CREDIT_AMOUNT_LIMIT) {
    throw new PlanError(`precio × cantidad debe ser mayor que 0 y menor que ${CREDIT_AMOUNT_LIMIT} (límite de elegibilidad de crédito).`);
  }
  const location = String(options.location ?? 'STORE-01');
  if (!/^[A-Z0-9-]{1,10}$/.test(location)) throw new PlanError(`--location inválida: ${location}.`);
  const categorySlug = String(options.categorySlug ?? 'tecnologia');
  if (!/^[a-z0-9-]{1,100}$/.test(categorySlug)) throw new PlanError(`--category inválida: ${categorySlug}.`);
  return {
    runId,
    users,
    throughputIterations,
    quantityPerIteration,
    throughputStock: throughputStock(throughputIterations, quantityPerIteration),
    contentionStock,
    creditUsers,
    creditWarmup,
    warmupStock: warmupStock(creditUsers, creditWarmup, quantityPerIteration),
    price: price.toFixed(2),
    location,
    categorySlug,
  };
}

/** Construye el plan completo: identificadores exactos de todo lo que se va a crear. */
export function buildPlan(params, { uuid = randomUUID } = {}) {
  const { runId } = params;
  const tag = `load-${runId}`;
  const emails = Array.from({ length: params.users }, (_, index) => `${tag}-u${String(index + 1).padStart(5, '0')}@example.com`);
  const stockByRole = { throughput: params.throughputStock, contention: params.contentionStock, warmup: params.warmupStock };
  // El SKU de calentamiento solo existe si hay clientes de crédito.
  const roles = SKU_ROLES.filter((role) => role !== 'warmup' || params.creditUsers > 0);
  const skus = roles.map((role) => ({
    role,
    productId: uuid(),
    skuId: uuid(),
    code: `${tag}-${role}`.toUpperCase(),
    slug: `${tag}-${role}`,
    name: `Producto de carga ${runId} (${role})`,
    price: params.price,
    stock: stockByRole[role],
    location: params.location,
    stockKey: `${tag}-stock-${role}`,
  }));
  // Los clientes de crédito son los primeros creditUsers (VU 1..n en k6).
  const creditEmails = emails.slice(0, params.creditUsers ?? 0);
  return { runId, tag, emails, creditEmails, skus };
}
