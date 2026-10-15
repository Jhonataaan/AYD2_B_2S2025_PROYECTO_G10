/**
 * Plan de una corrida sin crear nada (run-profile --dry-run): usuarios, stock
 * de cada SKU, duración aproximada y avisos. Módulo puro; se prueba con node:test.
 *
 * El máximo de iteraciones es una COTA SUPERIOR, para que el stock no se agote:
 *   - modelos abiertos (arrival-rate): integral de la tasa planificada;
 *   - modelos cerrados (VUs): VU·segundos / duración mínima de una iteración,
 *     contando solo el think time (latencia 0).
 * Cada iteración consume una unidad por cantidad comprada mientras dura la
 * corrida: la tradicional pagada (CONSUMED y luego despachada), el crédito
 * aprobado o pendiente (CONSUMED) y el crédito rechazado (reserva ACTIVE hasta
 * su TTL de 900 s). Por eso el máximo se compara con todo el stock de throughput.
 */
import { buildScenario, maxVus, parseDurationSeconds, plannedDurationSeconds } from '../k6/lib/config.js';
import { MAX_WARMUP_CHECKOUTS, throughputStock, warmupStock } from '../fixtures/lib/plan.mjs';

// Pausas (think time) y peticiones por iteración de cada ruta (k6/lib/flows/).
export const ROUTE_SHAPE = Object.freeze({
  traditional: { pauses: 5, requests: 7 },
  credit: { pauses: 3, requests: 4 },
});
export const RESERVATION_TTL_SECONDS = 900;
export const JWT_ACCESS_TTL_SECONDS = 900;
// Estimaciones de la sonda local (no son SLO): login con argon2 y pasos del calentamiento.
const LOGIN_SECONDS = 0.2;
const WARMUP_SECONDS_PER_CHECKOUT = 0.3;
// Orden de crédito sin solicitud: el barrido de recuperación la crea tras
// CREDIT_ORPHAN_ORDER_SECONDS (120) más su intervalo (60 s), y atiende a lo sumo
// CREDIT_RECOVERY_BATCH_SIZE (25) órdenes por pasada: 25 decisiones por minuto.
export const CREDIT_DECISION_LAG_SECONDS = 180;
export const SWEEP_ORDERS_PER_MINUTE = 25;
export const DEFAULT_DECISION_WAIT_MAX_SECONDS = 900;

/**
 * Tiempo que necesita el barrido para decidir N órdenes de crédito repartidas
 * en la duración de k6: desde el inicio, el mayor entre (duración + desfase) y
 * (desfase + N / 25 por minuto). La espera tras k6 es lo que excede la duración.
 */
export function decisionTimeline(creditOrders, plannedSeconds) {
  if (!creditOrders) return { creditOrders: 0, sweepSeconds: 0, waitAfterK6Seconds: 0 };
  const sweepSeconds = Math.ceil((creditOrders / SWEEP_ORDERS_PER_MINUTE) * 60);
  const totalSeconds = Math.max(plannedSeconds + CREDIT_DECISION_LAG_SECONDS, CREDIT_DECISION_LAG_SECONDS + sweepSeconds);
  return { creditOrders, sweepSeconds, waitAfterK6Seconds: totalSeconds - plannedSeconds };
}
const GRACEFUL_STOP_SECONDS = 30;

/** Integral de una curva lineal a tramos que parte de start. */
function area(start, stages) {
  let current = start;
  let total = 0;
  for (const stage of stages) {
    const seconds = parseDurationSeconds(stage.duration);
    total += ((current + stage.target) / 2) * seconds;
    current = stage.target;
  }
  return total;
}

/** VU·segundos de un modelo cerrado. */
export function vuSeconds(profile) {
  const scenario = buildScenario(profile);
  if (scenario.executor === 'constant-vus') return scenario.vus * parseDurationSeconds(scenario.duration);
  return area(scenario.startVUs ?? 0, scenario.stages);
}

/** Cota superior de iteraciones del perfil; null si no se puede acotar. */
export function maxIterations(profile) {
  const scenario = buildScenario(profile);
  if (scenario.executor === 'constant-arrival-rate') {
    return Math.ceil((scenario.rate * parseDurationSeconds(scenario.duration)) / parseDurationSeconds(scenario.timeUnit));
  }
  if (scenario.executor === 'ramping-arrival-rate') {
    return Math.ceil(area(scenario.startRate ?? 0, scenario.stages) / parseDurationSeconds(scenario.timeUnit));
  }
  const thinkSeconds = profile.thinkTimeMs / 1000;
  if (thinkSeconds <= 0) return null;
  const ratio = profile.creditRatio;
  const minIteration = thinkSeconds * ((1 - ratio) * ROUTE_SHAPE.traditional.pauses + ratio * ROUTE_SHAPE.credit.pauses);
  return Math.ceil(vuSeconds(profile) / minIteration);
}

/** Calentamiento por cliente de crédito (campo creditWarmup del perfil, 2 por defecto). */
export function warmupCheckouts(profile) {
  const value = profile.creditWarmup ?? 2;
  if (!Number.isInteger(value) || value < 1 || value > MAX_WARMUP_CHECKOUTS) {
    throw new Error(`creditWarmup debe ser un entero entre 1 y ${MAX_WARMUP_CHECKOUTS}.`);
  }
  return value;
}

export function planRun(profile, { decisionWaitMaxSeconds = DEFAULT_DECISION_WAIT_MAX_SECONDS } = {}) {
  const quantity = profile.quantity;
  const configured = Number(profile.stock?.throughputIterations);
  const creditUsers = profile.creditRatio > 0 ? profile.users : 0;
  const checkouts = creditUsers > 0 ? warmupCheckouts(profile) : 0;
  const estimatedMax = maxIterations(profile);
  const stock = {
    throughput: Number.isInteger(configured) && configured > 0 ? throughputStock(configured, quantity) : null,
    contention: profile.stock?.contentionStock ?? 10,
    warmup: warmupStock(creditUsers, checkouts, quantity),
  };
  const requiredThroughput = estimatedMax === null ? null : estimatedMax * quantity;
  const plannedSeconds = plannedDurationSeconds(profile);
  const creditOrders = creditUsers > 0 && estimatedMax !== null ? Math.ceil(estimatedMax * profile.creditRatio) : 0;
  const timeline = decisionTimeline(creditOrders, plannedSeconds);
  const duration = {
    k6Seconds: plannedSeconds + GRACEFUL_STOP_SECONDS,
    setupLoginSeconds: Math.ceil(profile.users * LOGIN_SECONDS),
    warmupSeconds: creditUsers > 0 ? Math.ceil(creditUsers * (checkouts + 1) * WARMUP_SECONDS_PER_CHECKOUT) : 0,
    // run-profile espera como mucho LOAD_DECISION_WAIT_MAX_S (900 s por defecto).
    creditDecisionWaitSeconds: creditUsers > 0 ? Math.min(timeline.waitAfterK6Seconds, decisionWaitMaxSeconds) : 0,
  };
  duration.totalApproxSeconds = Object.values(duration).reduce((sum, value) => sum + value, 0);

  const warnings = [];
  const notes = [];
  if (stock.throughput === null) warnings.push('Falta stock.throughputIterations: no se puede dimensionar el stock.');
  if (estimatedMax === null) {
    warnings.push('Sin think time el máximo de iteraciones de un modelo cerrado depende de la latencia: fija thinkTimeMs o un stock holgado.');
  } else if (stock.throughput !== null && stock.throughput < requiredThroughput) {
    warnings.push(`Stock de throughput insuficiente: ${stock.throughput} unidades frente a una cota de ${requiredThroughput} (${estimatedMax} iteraciones × ${quantity}). Sube stock.throughputIterations o habrá rechazos insufficient_stock.`);
  }
  if (creditUsers > 0) {
    notes.push(`Crédito: los rechazos retienen su reserva ACTIVE hasta el TTL (${RESERVATION_TTL_SECONDS} s); los aprobados y pendientes la dejan CONSUMED. Ya cuentan en la cota.`);
    notes.push(`Calentamiento: ${creditUsers} × ${checkouts} compras pagadas consumen hasta ${creditUsers * checkouts * quantity} de las ${stock.warmup} unidades del SKU warmup. La elegibilidad exige venta y pago registrados en ERP.`);
    notes.push(`Decisiones: la solicitud nace en el checkout y el worker la decide en segundos (0,4 a 0,8 s medidos el 14/10/2026). El barrido de recuperación (${SWEEP_ORDERS_PER_MINUTE} órdenes por minuto, desfase ~${CREDIT_DECISION_LAG_SECONDS} s) solo atiende órdenes huérfanas: la espera estimada para ${timeline.creditOrders} órdenes de crédito (~${Math.round(timeline.waitAfterK6Seconds / 60)} min tras k6) es una cota conservadora.`);
    if (timeline.waitAfterK6Seconds > decisionWaitMaxSeconds) {
      warnings.push(`La espera de decisiones (~${timeline.waitAfterK6Seconds} s tras k6) supera el tope de ${decisionWaitMaxSeconds} s (LOAD_DECISION_WAIT_MAX_S): quedarán decisiones sin medir. Acota el crédito del perfil (creditRatio, duración o tasa) a ~${SWEEP_ORDERS_PER_MINUTE} órdenes por minuto o sube el tope.`);
    }
  }
  if (plannedSeconds > JWT_ACCESS_TTL_SECONDS) {
    notes.push(`La corrida supera la vida del access token (${JWT_ACCESS_TTL_SECONDS} s): habrá renovaciones de sesión (no cuentan en la compra).`);
  }
  return {
    profileId: profile.id,
    executor: profile.executor,
    k6Executor: buildScenario(profile).executor,
    maxVus: maxVus(profile),
    users: profile.users,
    creditUsers,
    warmupCheckoutsPerUser: checkouts,
    quantity,
    iterations: { configured: Number.isInteger(configured) ? configured : null, estimatedMax },
    requiredThroughputUnits: requiredThroughput,
    stock,
    decisions: timeline,
    duration,
    warnings,
    notes,
  };
}

export function planText(plan) {
  const minutes = (seconds) => `${seconds} s (~${Math.round(seconds / 6) / 10} min)`;
  return [
    `Plan de ${plan.profileId} (modo seco: no se crea nada)`,
    `  executor: ${plan.executor}${plan.k6Executor !== plan.executor ? ` (k6: ${plan.k6Executor})` : ''}; VUs máximos: ${plan.maxVus}`,
    `  usuarios: ${plan.users}; de crédito: ${plan.creditUsers}${plan.creditUsers ? ` (calentamiento: ${plan.warmupCheckoutsPerUser} checkouts cada uno)` : ''}`,
    `  iteraciones: configuradas ${plan.iterations.configured ?? '—'}; cota superior estimada ${plan.iterations.estimatedMax ?? '—'}`,
    `  stock: throughput ${plan.stock.throughput ?? '—'} (necesario ≤ ${plan.requiredThroughputUnits ?? '—'}), contención ${plan.stock.contention}, warmup ${plan.stock.warmup}`,
    `  duración: k6 ${minutes(plan.duration.k6Seconds)}; logins ${plan.duration.setupLoginSeconds} s; calentamiento ~${plan.duration.warmupSeconds} s; espera de decisiones ${plan.duration.creditDecisionWaitSeconds} s${plan.decisions.waitAfterK6Seconds > plan.duration.creditDecisionWaitSeconds ? ` (tope; harían falta ${plan.decisions.waitAfterK6Seconds} s)` : ''}; total aprox. ${minutes(plan.duration.totalApproxSeconds)} (más prepare y cleanup por SQL)`,
    ...plan.warnings.map((warning) => `  AVISO: ${warning}`),
    ...plan.notes.map((note) => `  nota: ${note}`),
  ].join('\n');
}
