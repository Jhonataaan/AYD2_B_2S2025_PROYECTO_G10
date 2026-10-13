/**
 * Configuración de un perfil de carga (SGO3-13 / SGO3-16).
 *
 * Módulo puro (sin APIs de k6 ni de Node): lo usan main.js dentro de k6 y
 * run-profile.mjs en Node, y se prueba con node:test.
 *
 * Campos del perfil JSON:
 *   id, objective, status        identificación y estado ("por aprobar")
 *   executor                     constant-vus | ramping-vus | constant-arrival-rate | ramping-arrival-rate
 *   vus, duration, rampUp        modelo cerrado (constant-vus; rampUp > 0 se ejecuta como ramping-vus)
 *   stages                       ramping-vus / ramping-arrival-rate
 *   rate, timeUnit, startRate    modelos abiertos
 *   preAllocatedVUs, maxVUs      modelos abiertos
 *   creditRatio                  proporción de iteraciones de crédito (0..1)
 *   thinkTimeMs                  espera entre pasos
 *   users                        clientes a preparar (>= VUs máximos)
 *   quantity                     unidades por compra
 *   stock                        { throughputIterations, contentionStock } para prepare
 *   thresholds                   umbrales k6; vacío mientras no haya SLO aprobados
 *
 * Overrides por variable de entorno (para pruebas reducidas o ajustes puntuales):
 *   LOAD_VUS, LOAD_DURATION, LOAD_RAMP_UP, LOAD_THINK_TIME_MS, LOAD_RATE,
 *   LOAD_MAX_VUS, LOAD_PRE_ALLOCATED_VUS, LOAD_USERS, LOAD_CREDIT_RATIO,
 *   LOAD_THROUGHPUT_ITERATIONS.
 */

export const EXECUTORS = ['constant-vus', 'ramping-vus', 'constant-arrival-rate', 'ramping-arrival-rate'];
const PROFILE_ID = /^[a-z0-9][a-z0-9-]{1,40}$/;
const DURATION = /^(\d+h)?(\d+m)?(\d+s)?$/;

export class ProfileError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ProfileError';
  }
}

/** Convierte "1h2m3s", "10m", "45s" en segundos. */
export function parseDurationSeconds(value) {
  const text = String(value ?? '').trim();
  if (!text || !DURATION.test(text)) throw new ProfileError(`Duración inválida: "${value}" (usa por ejemplo 45s, 10m, 1h5m).`);
  const parts = { h: 3600, m: 60, s: 1 };
  let total = 0;
  for (const match of text.matchAll(/(\d+)([hms])/g)) total += Number(match[1]) * parts[match[2]];
  return total;
}

function positiveInt(name, value) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1) throw new ProfileError(`${name} debe ser un entero positivo (recibido: ${value}).`);
  return number;
}

function ratio(name, value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number > 1) throw new ProfileError(`${name} debe estar entre 0 y 1 (recibido: ${value}).`);
  return number;
}

/** Lee y valida el JSON de un perfil. */
export function parseProfile(text) {
  let profile;
  try {
    profile = JSON.parse(text);
  } catch {
    throw new ProfileError('El perfil no es JSON válido.');
  }
  return validateProfile(profile);
}

export function validateProfile(profile) {
  if (!PROFILE_ID.test(String(profile.id ?? ''))) throw new ProfileError(`id de perfil inválido: "${profile.id}".`);
  if (!EXECUTORS.includes(profile.executor)) {
    throw new ProfileError(`executor "${profile.executor}" no soportado: usa ${EXECUTORS.join(', ')}.`);
  }
  const p = { ...profile };
  p.creditRatio = ratio('creditRatio', p.creditRatio ?? 0);
  p.thinkTimeMs = Number(p.thinkTimeMs ?? 0);
  if (!Number.isFinite(p.thinkTimeMs) || p.thinkTimeMs < 0) throw new ProfileError('thinkTimeMs debe ser >= 0.');
  p.quantity = positiveInt('quantity', p.quantity ?? 1);
  p.thresholds = p.thresholds ?? {};
  if (typeof p.thresholds !== 'object' || Array.isArray(p.thresholds)) throw new ProfileError('thresholds debe ser un objeto.');

  if (p.executor === 'constant-vus') {
    p.vus = positiveInt('vus', p.vus);
    parseDurationSeconds(p.duration);
    if (p.rampUp) parseDurationSeconds(p.rampUp);
  } else if (p.executor === 'ramping-vus') {
    requireStages(p, 'target');
  } else if (p.executor === 'constant-arrival-rate') {
    p.rate = positiveInt('rate', p.rate);
    parseDurationSeconds(p.duration);
    requireArrivalVus(p);
  } else {
    requireStages(p, 'target');
    p.startRate = Number(p.startRate ?? 0);
    requireArrivalVus(p);
  }
  p.users = positiveInt('users', p.users ?? maxVus(p));
  if (p.users < maxVus(p)) {
    throw new ProfileError(`users (${p.users}) debe ser >= VUs máximos (${maxVus(p)}): cada VU usa su propio cliente.`);
  }
  return p;
}

function requireStages(p, key) {
  if (!Array.isArray(p.stages) || p.stages.length === 0) throw new ProfileError(`${p.executor} requiere stages.`);
  for (const stage of p.stages) {
    parseDurationSeconds(stage.duration);
    if (!Number.isInteger(stage[key]) || stage[key] < 0) throw new ProfileError(`Cada stage requiere ${key} entero >= 0.`);
  }
}

function requireArrivalVus(p) {
  p.preAllocatedVUs = positiveInt('preAllocatedVUs', p.preAllocatedVUs);
  p.maxVUs = positiveInt('maxVUs', p.maxVUs ?? p.preAllocatedVUs);
  if (p.maxVUs < p.preAllocatedVUs) throw new ProfileError('maxVUs debe ser >= preAllocatedVUs.');
  p.timeUnit = p.timeUnit ?? '1s';
  parseDurationSeconds(p.timeUnit);
}

/** Aplica overrides de entorno y vuelve a validar. */
export function applyOverrides(profile, env = {}) {
  const p = { ...profile };
  const set = (name, key, transform = (v) => v) => {
    if (env[name] !== undefined && env[name] !== '') p[key] = transform(env[name]);
  };
  set('LOAD_VUS', 'vus', Number);
  set('LOAD_DURATION', 'duration');
  set('LOAD_RAMP_UP', 'rampUp');
  set('LOAD_THINK_TIME_MS', 'thinkTimeMs', Number);
  set('LOAD_RATE', 'rate', Number);
  set('LOAD_MAX_VUS', 'maxVUs', Number);
  set('LOAD_PRE_ALLOCATED_VUS', 'preAllocatedVUs', Number);
  set('LOAD_CREDIT_RATIO', 'creditRatio', Number);
  if (env.LOAD_THROUGHPUT_ITERATIONS) {
    p.stock = { ...(p.stock ?? {}), throughputIterations: Number(env.LOAD_THROUGHPUT_ITERATIONS) };
  }
  if (env.LOAD_USERS) {
    p.users = Number(env.LOAD_USERS);
  } else if (env.LOAD_VUS || env.LOAD_MAX_VUS) {
    // Si solo se reducen los VUs, los usuarios a preparar siguen a los VUs.
    p.users = undefined;
  }
  return validateProfile(p);
}

/** VUs máximos que puede usar el perfil (uno por cliente preparado). */
export function maxVus(p) {
  if (p.executor === 'constant-vus') return p.vus;
  if (p.executor === 'ramping-vus') return Math.max(p.startVUs ?? 0, ...p.stages.map((stage) => stage.target));
  return p.maxVUs;
}

/**
 * Escenario k6. constant-vus con rampUp se ejecuta como ramping-vus
 * (subida lineal y meseta): k6 no admite rampa en constant-vus y el modelo
 * sigue siendo cerrado.
 */
export function buildScenario(p) {
  const common = { gracefulStop: '30s' };
  if (p.executor === 'constant-vus') {
    if (p.rampUp && parseDurationSeconds(p.rampUp) > 0) {
      return {
        ...common,
        executor: 'ramping-vus',
        startVUs: 0,
        stages: [{ duration: p.rampUp, target: p.vus }, { duration: p.duration, target: p.vus }],
        gracefulRampDown: '30s',
      };
    }
    return { ...common, executor: 'constant-vus', vus: p.vus, duration: p.duration };
  }
  if (p.executor === 'ramping-vus') {
    return { ...common, executor: 'ramping-vus', startVUs: p.startVUs ?? 0, stages: p.stages, gracefulRampDown: '30s' };
  }
  if (p.executor === 'constant-arrival-rate') {
    return {
      ...common, executor: 'constant-arrival-rate', rate: p.rate, timeUnit: p.timeUnit, duration: p.duration,
      preAllocatedVUs: p.preAllocatedVUs, maxVUs: p.maxVUs,
    };
  }
  return {
    ...common, executor: 'ramping-arrival-rate', startRate: p.startRate, timeUnit: p.timeUnit, stages: p.stages,
    preAllocatedVUs: p.preAllocatedVUs, maxVUs: p.maxVUs,
  };
}

/** Duración planificada en segundos, sin contar gracefulStop. */
export function plannedDurationSeconds(p) {
  if (p.executor === 'constant-vus' || p.executor === 'constant-arrival-rate') {
    return parseDurationSeconds(p.duration) + (p.executor === 'constant-vus' && p.rampUp ? parseDurationSeconds(p.rampUp) : 0);
  }
  return p.stages.reduce((sum, stage) => sum + parseDurationSeconds(stage.duration), 0);
}

/**
 * setupTimeout para el login secuencial de todos los VUs en setup(): cada login
 * paga argon2id. Por defecto 3 s por login con un mínimo de 60 s (el valor de k6).
 */
export function setupTimeoutSeconds(users, secondsPerLogin = 3) {
  return Math.max(60, Math.ceil(users * secondsPerLogin) + 30);
}
