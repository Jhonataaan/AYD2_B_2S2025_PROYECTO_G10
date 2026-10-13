/**
 * Entrada única de k6 para los perfiles de carga (SGO3-13) y estrés (SGO3-16).
 *
 * Variables (las pasa run-profile.mjs; nunca van en el perfil):
 *   TARGET_URL            API destino con el prefijo /api (por ejemplo http://host:8080/api)
 *   LOAD_PROFILE_FILE     ruta del perfil JSON (lib/config.js)
 *   LOAD_MANIFEST_FILE    manifest de prepare.mjs (status "ready")
 *   LOAD_CLIENT_PASSWORD  contraseña de los clientes de carga; nunca se registra
 *   LOAD_HTTP_TIMEOUT     timeout por petición (30s)
 *   LOAD_SUMMARY_FILE     dónde escribir el resumen JSON (métricas y estado, sin setup_data)
 *   LOAD_* de lib/config.js para pruebas reducidas (LOAD_VUS, LOAD_DURATION, ...)
 *
 * setup() inicia sesión con todos los clientes fuera de la medición (argon2id)
 * y, si el perfil tiene crédito, verifica que todos sigan siendo ELIGIBLE.
 * Cada VU usa su propio cliente y su propio carrito. La ruta de cada iteración
 * (crédito o tradicional) es determinista: lib/mix.js con semilla LOAD_MIX_SEED
 * o, por defecto, el run-id.
 */
import { Counter } from 'k6/metrics';
import { applyOverrides, buildScenario, parseProfile, setupTimeoutSeconds } from './lib/config.js';
import { configureHttp, operationKeys, request } from './lib/http.js';
import { ensureSession, login } from './lib/session.js';
import { eligibilityVerdict, emailForVu, runDataFromManifest } from './lib/run-data.js';
import { exportableSummary, summaryText } from './lib/summary-text.js';
import { chooseRoute, ROUTE } from './lib/mix.js';
import { traditionalPurchase } from './lib/flows/traditional.js';
import { creditPurchase } from './lib/flows/credit.js';

for (const name of ['TARGET_URL', 'LOAD_PROFILE_FILE', 'LOAD_MANIFEST_FILE', 'LOAD_CLIENT_PASSWORD']) {
  if (!__ENV[name]) throw new Error(`Falta la variable ${name}.`);
}

const profile = applyOverrides(parseProfile(open(__ENV.LOAD_PROFILE_FILE)), __ENV);
const run = runDataFromManifest(JSON.parse(open(__ENV.LOAD_MANIFEST_FILE)), profile);
if (profile.creditRatio > 0 && run.creditUsers < run.emails.length) {
  // Con mezcla, cualquier VU puede tocar la ruta de crédito: todos deben estar calentados.
  throw new Error(`El perfil ${profile.id} usa crédito y la corrida calentó ${run.creditUsers} de ${run.emails.length} clientes: repite prepare con --credit-users ${run.emails.length}.`);
}
const mixSeed = __ENV.LOAD_MIX_SEED || run.runId;
configureHttp({ baseUrl: __ENV.TARGET_URL, runId: run.runId, timeout: __ENV.LOAD_HTTP_TIMEOUT || '30s' });
const routeIterations = {
  [ROUTE.CREDIT]: new Counter('iterations_credit'),
  [ROUTE.TRADITIONAL]: new Counter('iterations_traditional'),
};

// Submétricas de observación por motivo: 'count>=0' nunca falla, solo hace que
// k6 exporte el desglose en el resumen. No son SLO.
const OBSERVED_REASONS = {
  valid_rejections: ['insufficient_stock', 'payment_rejected', 'credit_ineligible'],
  dependency_unavailable: ['payment_without_result', 'credit_indeterminate'],
  technical_errors: [
    'network_or_timeout', 'unauthorized_with_token', 'cart_version_conflict', 'payment_unexpected_status',
    'credit_unexpected_order_status',
  ],
};
const observation = {};
for (const [name, reasons] of Object.entries(OBSERVED_REASONS)) {
  for (const reason of reasons) observation[`${name}{reason:${reason}}`] = ['count>=0'];
}
// Checkouts correctos por modalidad: verify.mjs (C1) los compara con las órdenes en BD.
for (const endpoint of ['checkout_payklik', 'checkout_credit']) observation[`purchase_steps_ok{endpoint:${endpoint}}`] = ['count>=0'];

export const options = {
  scenarios: { [profile.id]: { ...buildScenario(profile), exec: 'purchase' } },
  thresholds: { ...observation, ...profile.thresholds },
  setupTimeout: `${setupTimeoutSeconds(profile.users)}s`,
  summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max', 'count'],
  tags: { run_id: run.runId, profile: profile.id },
};

export function setup() {
  const sessions = [];
  let failed = 0;
  for (const email of run.emails) {
    const session = login(email, __ENV.LOAD_CLIENT_PASSWORD);
    if (session) sessions.push(session);
    else failed += 1;
  }
  if (failed > 0) {
    // Sin todas las sesiones no se mide: un VU sin cliente compartiría carrito.
    throw new Error(`No se pudo iniciar sesión con ${failed} de ${run.emails.length} clientes de carga.`);
  }
  if (profile.creditRatio > 0) verifyEligibility(sessions);
  return { sessions };
}

/**
 * Elegibilidad justo antes de medir: el historial vive en memoria del
 * simulador ERP y se pierde si se reinicia. El endpoint evalúa el carrito, así
 * que se agrega una unidad del SKU que se comprará y se vacía después. Va con
 * flow=setup: no entra en las métricas de compra.
 */
function verifyEligibility(sessions) {
  const results = [];
  for (const item of sessions) {
    const common = { token: item.token, flow: 'setup', correlationId: `load-${run.runId}-setup-eligibility` };
    request({ ...common, method: 'DELETE', path: '/carts/current', step: 'cart_clear' });
    request({ ...common, method: 'POST', path: '/carts/current/items', step: 'cart_add', body: { skuId: run.product.skuId, quantity: profile.quantity } });
    const res = request({ ...common, method: 'GET', path: '/checkouts/credit-eligibility', step: 'credit_eligibility' });
    request({ ...common, method: 'DELETE', path: '/carts/current', step: 'cart_clear' });
    results.push({ status: res.status === 200 ? res.body?.status : `HTTP_${res.status}`, reasons: res.body?.publicReasonCodes ?? [] });
  }
  const verdict = eligibilityVerdict(results);
  console.log(`[setup] elegibilidad antes de medir: ${JSON.stringify(verdict.byStatus)}`);
  if (!verdict.ok) {
    throw new Error(
      `No se mide: solo ${verdict.eligible} de ${verdict.total} clientes son ELIGIBLE (${JSON.stringify(verdict.byStatus)}). `
        + 'Si el simulador ERP se reinició, su historial en memoria se perdió: repite prepare con --credit-users.',
    );
  }
}

// Sesión del VU: se toma de setup() y se renueva con re-login si va a vencer.
let session = null;

export function purchase(data) {
  if (!session) {
    const email = emailForVu(run.emails, __VU);
    session = data.sessions.find((item) => item.email === email);
    if (!session) throw new Error(`Sin sesión para el VU ${__VU}.`);
  }
  session = ensureSession(session, __ENV.LOAD_CLIENT_PASSWORD);
  if (session.invalid) return;

  const route = chooseRoute(mixSeed, __VU, __ITER, profile.creditRatio);
  routeIterations[route].add(1);
  const flow = route === ROUTE.CREDIT ? creditPurchase : traditionalPurchase;
  const outcome = flow({
    session,
    run,
    keys: operationKeys(run.runId, __VU, __ITER),
    quantity: profile.quantity,
    thinkTimeMs: profile.thinkTimeMs,
  });
  // Un 401 con token vigente fuerza re-login en la siguiente iteración.
  if (outcome.unauthorized) session = { ...session, invalid: true };
}

// Sustituye --summary-export, que incluye setup_data (los tokens de setup()).
export function handleSummary(data) {
  const outputs = { stdout: summaryText(data) };
  if (__ENV.LOAD_SUMMARY_FILE) outputs[__ENV.LOAD_SUMMARY_FILE] = JSON.stringify(exportableSummary(data), null, 2);
  return outputs;
}
