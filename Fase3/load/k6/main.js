/**
 * Entrada única de k6 para los perfiles de carga (SGO3-13) y estrés (SGO3-16).
 *
 * Variables (las pasa run-profile.mjs; nunca van en el perfil):
 *   TARGET_URL            API destino con el prefijo /api (por ejemplo http://host:8080/api)
 *   LOAD_PROFILE_FILE     ruta del perfil JSON (lib/config.js)
 *   LOAD_MANIFEST_FILE    manifest de prepare.mjs (status "ready")
 *   LOAD_CLIENT_PASSWORD  contraseña de los clientes de carga; nunca se registra
 *   LOAD_HTTP_TIMEOUT     timeout por petición (30s)
 *   LOAD_* de lib/config.js para pruebas reducidas (LOAD_VUS, LOAD_DURATION, ...)
 *
 * setup() inicia sesión con todos los clientes fuera de la medición (argon2id).
 * Cada VU usa su propio cliente y su propio carrito.
 */
import { applyOverrides, buildScenario, parseProfile, setupTimeoutSeconds } from './lib/config.js';
import { configureHttp, operationKeys } from './lib/http.js';
import { ensureSession, login } from './lib/session.js';
import { emailForVu, runDataFromManifest } from './lib/run-data.js';
import { traditionalPurchase } from './lib/flows/traditional.js';

for (const name of ['TARGET_URL', 'LOAD_PROFILE_FILE', 'LOAD_MANIFEST_FILE', 'LOAD_CLIENT_PASSWORD']) {
  if (!__ENV[name]) throw new Error(`Falta la variable ${name}.`);
}

const profile = applyOverrides(parseProfile(open(__ENV.LOAD_PROFILE_FILE)), __ENV);
if (profile.creditRatio > 0) {
  throw new Error(`El perfil ${profile.id} tiene creditRatio ${profile.creditRatio}: la ruta de crédito todavía no está implementada.`);
}
const run = runDataFromManifest(JSON.parse(open(__ENV.LOAD_MANIFEST_FILE)), profile);
configureHttp({ baseUrl: __ENV.TARGET_URL, runId: run.runId, timeout: __ENV.LOAD_HTTP_TIMEOUT || '30s' });

export const options = {
  scenarios: { [profile.id]: { ...buildScenario(profile), exec: 'purchase' } },
  thresholds: profile.thresholds,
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
  return { sessions };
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

  const outcome = traditionalPurchase({
    session,
    run,
    keys: operationKeys(run.runId, __VU, __ITER),
    quantity: profile.quantity,
    thinkTimeMs: profile.thinkTimeMs,
  });
  // Un 401 con token vigente fuerza re-login en la siguiente iteración.
  if (outcome.unauthorized) session = { ...session, invalid: true };
}
