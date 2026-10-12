/**
 * Peticiones HTTP del harness dentro de k6: tag por paso, llaves de
 * idempotencia y correlación derivadas del run-id, el VU y la iteración,
 * clasificación de cada respuesta y métricas propias.
 *
 * Métricas:
 *   - step_<paso>_duration (Trend): latencia por paso del flujo de compra
 *     (flow=purchase). Los logins de sesión (flow=session, en setup y en
 *     renovaciones) van solo a step_session_login_duration y no se mezclan
 *     con la compra.
 *   - technical_errors, valid_rejections, dependency_unavailable (Counter):
 *     totales; y technical_errors_<paso> por paso.
 * Nunca se registran cuerpos de respuesta, tokens ni contraseñas.
 */
import http from 'k6/http';
import { Counter, Trend } from 'k6/metrics';
import { CATEGORY, STEPS, classify } from './classify.js';

const trends = Object.fromEntries(STEPS.map((step) => [step, new Trend(`step_${step}_duration`, true)]));
const technicalByStep = Object.fromEntries(STEPS.map((step) => [step, new Counter(`technical_errors_${step}`)]));
const counters = {
  [CATEGORY.TECHNICAL]: new Counter('technical_errors'),
  [CATEGORY.VALID_REJECTION]: new Counter('valid_rejections'),
  [CATEGORY.DEPENDENCY]: new Counter('dependency_unavailable'),
};
const purchaseOk = new Counter('purchase_steps_ok');

let settings = { baseUrl: '', timeout: '30s', runId: 'sinrun', maxLoggedErrors: 20 };
let loggedErrors = 0;

export function configureHttp(next) {
  settings = { ...settings, ...next, baseUrl: String(next.baseUrl ?? settings.baseUrl).replace(/\/+$/, '') };
}

/**
 * Llaves de una iteración, únicas por corrida, VU e iteración:
 * load-<runId>-v<vu>-i<iter>[-paso]. Cumplen [a-zA-Z0-9._:-]{8,128}, que exige
 * la API tanto para Idempotency-Key como para X-Correlation-Id.
 */
export function operationKeys(runId, vu, iteration) {
  const base = `load-${runId}-v${vu}-i${iteration}`;
  return { correlationId: base, checkout: `${base}-checkout`, payment: `${base}-payment` };
}

function parseBody(res) {
  if (!res.body) return null;
  try {
    return JSON.parse(res.body);
  } catch {
    return null;
  }
}

/**
 * Ejecuta una petición y la clasifica.
 * @returns {{status:number, body:any, category:string, reason:string}}
 */
export function request({ method, path, step, token, body, idempotencyKey, correlationId, flow = 'purchase' }) {
  const headers = {
    ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
    ...(correlationId ? { 'X-Correlation-Id': correlationId } : {}),
  };
  const res = http.request(method, `${settings.baseUrl}${path}`, body === undefined ? null : JSON.stringify(body), {
    headers,
    timeout: settings.timeout,
    // El nombre agrupa las URL con ids en una sola serie (evita una serie por orden).
    tags: { endpoint: step, flow, name: `${method} ${step}` },
  });
  const parsed = parseBody(res);
  const result = classify(step, { status: res.status, body: parsed });

  // Los logins (setup y renovaciones) tienen su propia serie y no entran en la compra.
  if (flow === 'purchase' || step === 'session_login') trends[step].add(res.timings.duration);
  if (flow === 'purchase' && result.category === CATEGORY.OK) purchaseOk.add(1, { endpoint: step });
  if (result.category !== CATEGORY.OK) {
    counters[result.category].add(1, { endpoint: step, reason: result.reason });
    if (result.category === CATEGORY.TECHNICAL) {
      technicalByStep[step].add(1);
      if (loggedErrors < settings.maxLoggedErrors) {
        loggedErrors += 1;
        // Solo paso, estado y motivo: nunca cuerpos, tokens ni URLs con datos.
        console.warn(`[error técnico] paso=${step} estado=${res.status} motivo=${result.reason}`);
      }
    }
  }
  return { status: res.status, body: parsed, category: result.category, reason: result.reason };
}
