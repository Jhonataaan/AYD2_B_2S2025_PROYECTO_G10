#!/usr/bin/env node
/**
 * Ejecuta un perfil de carga de punta a punta (SGO3-13 / SGO3-16):
 *   salvaguarda → prepare.mjs → k6 en Docker → espera de decisiones de crédito
 *   (SQL) → verificación de consistencia C1 a C12 (lib/verify.mjs) →
 *   configuración efectiva y backlog del outbox → cleanup.mjs (siempre, en
 *   finally) → resumen en runs/<run-id>/ (summary.json y summary.md).
 *
 * Uso:
 *   node Fase3/load/run-profile.mjs --profile Fase3/load/k6/profiles/load-01.json [--run-id <id>]
 *   node Fase3/load/run-profile.mjs --profile <perfil.json> --dry-run
 *   node Fase3/load/run-profile.mjs --profile <perfil.json> --external-fixtures --manifest <ruta>
 *
 * --external-fixtures (staging): los fixtures los prepara y limpia el Cloud Run
 * Job de fixtures. run-profile aplica la salvaguarda y ejecuta solo k6 y el
 * resumen, SIN SQL: no hay prepare, cleanup, espera de decisiones, configuración
 * efectiva ni backlog del outbox. --manifest acepta el manifest JSON o el log
 * del Job que contiene el bloque de prepare --print-manifest.
 *
 * --dry-run imprime el plan (usuarios, stock de cada SKU, duración aproximada y
 * avisos; lib/stock-plan.mjs) sin crear nada y sin necesitar la salvaguarda.
 * Con creditRatio > 0, prepare calienta a todos los clientes (--credit-users)
 * con creditWarmup checkouts sin pagar (2 por defecto).
 *
 * Variables:
 *   - Salvaguarda (antes de crear nada): TARGET_URL, LOAD_ALLOWED_HOSTS,
 *     LOAD_TEST_CONFIRM, LOAD_TARGET_ENV; y las de lib/db.mjs.
 *   - LOAD_STOCK_PASSWORD y LOAD_CLIENT_PASSWORD: obligatorias; solo viajan por
 *     entorno (a k6 por nombre, `docker run -e NOMBRE`) y nunca se imprimen.
 *   - LOAD_K6_TARGET_URL: URL de la API vista desde el contenedor de k6. Por
 *     defecto, TARGET_URL con localhost/127.0.0.1 cambiado a host.docker.internal.
 *   - LOAD_K6_IMAGE: imagen de k6 (grafana/k6:0.54.0).
 *   - LOAD_DECISION_WAIT_MAX_S: tope de la espera de decisiones de crédito (900).
 *   - LOAD_DECISION_POLL_S: intervalo de consulta de esa espera (10).
 *   - Overrides de lib/config.js para pruebas reducidas: LOAD_VUS, LOAD_DURATION,
 *     LOAD_RAMP_UP, LOAD_THINK_TIME_MS, LOAD_USERS, LOAD_THROUGHPUT_ITERATIONS, ...
 *
 * Código de salida: 0 solo si k6 y cleanup terminan en 0 y verify no tiene FALLAS. Sin SLO aprobados el
 * perfil no define thresholds, así que k6 solo falla por errores de ejecución.
 */
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync, createWriteStream } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { applyOverrides, buildScenario, maxVus, parseProfile, plannedDurationSeconds, ProfileError } from './k6/lib/config.js';
import { assertSafeTarget, GuardError } from './fixtures/lib/guard.mjs';
import { createDb, DbError } from './fixtures/lib/db.mjs';
import { makeRunId, assertRunId, PlanError } from './fixtures/lib/plan.mjs';
import { assertNoSecrets, extractManifest, ManifestError, readManifest, redact, runsDir } from './fixtures/lib/manifest.mjs';
import { runVerify, verifyText } from './lib/verify.mjs';
import { buildSummary, summaryMarkdown } from './lib/summary.mjs';
import { DEFAULT_DECISION_WAIT_MAX_SECONDS, planRun, planText, warmupCheckouts } from './lib/stock-plan.mjs';
import { buildDecisionReport, decisionDetails, outboxBacklog, waitDecisions } from './lib/decisions.mjs';
import { readRuntimeConfig } from './lib/runtime-config.mjs';

const LOAD_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_DIR = path.resolve(LOAD_DIR, '..', '..');
const DEFAULT_K6_IMAGE = 'grafana/k6:0.54.0';
const OVERRIDE_VARS = [
  'LOAD_VUS', 'LOAD_DURATION', 'LOAD_RAMP_UP', 'LOAD_THINK_TIME_MS', 'LOAD_RATE', 'LOAD_MAX_VUS',
  'LOAD_PRE_ALLOCATED_VUS', 'LOAD_USERS', 'LOAD_CREDIT_RATIO', 'LOAD_THROUGHPUT_ITERATIONS', 'LOAD_MIX_SEED',
  'LOAD_DECISION_WAIT_MAX_S',
];

function secondsVar(name, fallback) {
  const value = Number(env[name] || fallback);
  if (!Number.isFinite(value) || value <= 0) throw new RunError(`${name} debe ser un número positivo de segundos.`);
  return value;
}
const env = process.env;

class RunError extends Error {
  constructor(message) {
    super(message);
    this.name = 'RunError';
  }
}

const secrets = () => [env.LOAD_STOCK_PASSWORD, env.LOAD_CLIENT_PASSWORD, env.DB_PASSWORD].filter(Boolean);

/** URL que usa k6 desde su contenedor: localhost del host pasa a host.docker.internal. */
export function k6TargetUrl(targetUrl, override) {
  if (override) return override;
  const url = new URL(targetUrl);
  if (['localhost', '127.0.0.1'].includes(url.hostname)) url.hostname = 'host.docker.internal';
  return url.toString().replace(/\/$/, '');
}

/**
 * Ejecuta un proceso, reenvía su salida línea a línea con los secretos
 * ocultos y la guarda (también oculta) en logFile. Devuelve el código de salida.
 */
function run(command, args, { logFile, cwd = REPO_DIR, childEnv = env } = {}) {
  return new Promise((resolve) => {
    const log = logFile ? createWriteStream(logFile, { flags: 'a' }) : null;
    const child = spawn(command, args, { cwd, env: childEnv, stdio: ['ignore', 'pipe', 'pipe'] });
    const forward = (stream, target) => {
      let pending = '';
      stream.setEncoding('utf8');
      stream.on('data', (chunk) => {
        pending += chunk;
        const lines = pending.split(/\r?\n/);
        pending = lines.pop();
        for (const line of lines) {
          const safe = redact(line, secrets());
          target.write(`${safe}\n`);
          log?.write(`${safe}\n`);
        }
      });
      stream.on('end', () => {
        if (pending) {
          const safe = redact(pending, secrets());
          target.write(`${safe}\n`);
          log?.write(`${safe}\n`);
        }
      });
    };
    forward(child.stdout, process.stdout);
    forward(child.stderr, process.stderr);
    child.on('error', (error) => {
      process.stderr.write(`No se pudo ejecutar ${command}: ${error.message}\n`);
      log?.end();
      resolve(127);
    });
    child.on('close', (code, signal) => {
      log?.end();
      resolve(code ?? (signal ? 130 : 1));
    });
  });
}

/** Argumentos de `docker run` para k6: el secreto viaja por nombre, nunca por valor. */
function buildK6Args({ runId, runDir, k6Target, k6Image }) {
  return [
    'run', '--rm', '--name', `sgo-load-k6-${runId}`,
    '--add-host', 'host.docker.internal:host-gateway',
    '--mount', `type=bind,source=${path.join(LOAD_DIR, 'k6')},target=/k6,readonly`,
    '--mount', `type=bind,source=${runDir},target=/run-data`,
    '-e', `TARGET_URL=${k6Target}`,
    '-e', 'LOAD_PROFILE_FILE=/run-data/profile.json',
    '-e', 'LOAD_MANIFEST_FILE=/run-data/manifest.json',
    '-e', 'LOAD_SUMMARY_FILE=/run-data/k6-summary.json',
    // Secreto por nombre: Docker toma el valor del entorno de este proceso.
    '-e', 'LOAD_CLIENT_PASSWORD',
    ...(env.LOAD_HTTP_TIMEOUT ? ['-e', 'LOAD_HTTP_TIMEOUT'] : []),
    ...(env.LOAD_TOKEN_RENEW_MARGIN_S ? ['-e', 'LOAD_TOKEN_RENEW_MARGIN_S'] : []),
    ...(env.LOAD_MIX_SEED ? ['-e', 'LOAD_MIX_SEED'] : []),
    k6Image, 'run', '--quiet', '/k6/main.js',
  ];
}

/**
 * Comando de la corrida para el resumen: rutas relativas al repositorio y las
 * variables de override (nunca secretos; solo nombres de OVERRIDE_VARS).
 */
function commandLine() {
  const args = process.argv.slice(2).map((arg) => (path.isAbsolute(arg) ? path.relative(REPO_DIR, arg).split(path.sep).join('/') : arg));
  const overrides = OVERRIDE_VARS.filter((name) => env[name]).map((name) => `${name}=${env[name]}`);
  return [...overrides, 'node', 'Fase3/load/run-profile.mjs', ...args].join(' ');
}

/** Escribe summary.json y summary.md (aunque k6 no haya llegado a correr). */
function writeRunSummary({ runDir, runId, profile, k6ExitCode, cleanupExitCode, meta }) {
  const exportFile = path.join(runDir, 'k6-summary.json');
  const exported = existsSync(exportFile) ? JSON.parse(readFileSync(exportFile, 'utf8')) : null;
  if (exported) {
    // Segunda barrera: el export nunca debe conservar setup_data ni tokens.
    delete exported.setup_data;
    writeFileSync(exportFile, redact(`${JSON.stringify(exported, null, 2)}\n`, secrets()));
  }
  const summary = buildSummary({
    profile,
    runId,
    exported,
    k6ExitCode,
    cleanupExitCode,
    meta: {
      maxVus: maxVus(profile),
      k6Executor: buildScenario(profile).executor,
      plannedSeconds: plannedDurationSeconds(profile),
      commit: gitCommit(),
      command: commandLine(),
      finishedAt: new Date().toISOString(),
      ...meta,
    },
  });
  writeFileSync(path.join(runDir, 'summary.json'), redact(`${JSON.stringify(summary, null, 2)}\n`, secrets()));
  writeFileSync(path.join(runDir, 'summary.md'), redact(summaryMarkdown(summary), secrets()));
  console.log(`\nResumen: ${path.join(runDir, 'summary.md')}`);
}

const EXTERNAL_FIXTURES_NOTE = 'Fixtures externos (Cloud Run Job): la consistencia por SQL (C10–C12), las decisiones de crédito, la configuración efectiva y el backlog del outbox NO son verificables en este modo; el Job prepara y limpia los datos.';

/**
 * Modo de fixtures externos: salvaguarda → k6 → resumen, sin SQL. El cleanup
 * lo ejecuta el Job; al terminar se recuerda, aun si k6 falla.
 */
async function runExternal({ values, profile }) {
  if (!values.manifest) {
    throw new RunError('--external-fixtures requiere --manifest <ruta> (el manifest JSON o el log del Job con el bloque de prepare --print-manifest).');
  }
  const manifest = extractManifest(readFileSync(path.resolve(values.manifest), 'utf8'));
  // Salvaguarda sin base de datos: este modo no usa SQL.
  const target = assertSafeTarget(env);
  if (!env.LOAD_CLIENT_PASSWORD) throw new RunError('Falta LOAD_CLIENT_PASSWORD en el entorno.');
  const runId = assertRunId(manifest.runId);
  if (manifest.status !== 'ready') {
    throw new RunError(`La corrida ${runId} no está lista (status "${manifest.status}"): revisa el log del prepare del Job.`);
  }
  if (manifest.target?.hostname && manifest.target.hostname !== target.hostname) {
    console.warn(`AVISO: el Job preparó la corrida contra ${manifest.target.hostname} y TARGET_URL apunta a ${target.hostname}; deben ser la misma API (o su proxy).`);
  }
  assertNoSecrets(manifest, secrets());
  const runDir = path.join(runsDir(env), runId);
  if (existsSync(path.join(runDir, 'summary.json'))) throw new RunError(`La corrida ${runId} ya tiene resumen en ${runDir}.`);
  mkdirSync(runDir, { recursive: true });
  writeFileSync(path.join(runDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  writeFileSync(path.join(runDir, 'profile.json'), `${JSON.stringify(profile, null, 2)}\n`);
  const k6Image = env.LOAD_K6_IMAGE?.trim() || DEFAULT_K6_IMAGE;
  const k6Target = k6TargetUrl(target.targetUrl, env.LOAD_K6_TARGET_URL?.trim());
  const startedAt = new Date().toISOString();
  console.log(`Perfil ${profile.id} — corrida ${runId} (fixtures externos) contra ${target.hostname} (${target.targetEnv}).`);

  let k6ExitCode = null;
  try {
    k6ExitCode = await run('docker', buildK6Args({ runId, runDir, k6Target, k6Image }), { logFile: path.join(runDir, 'k6.log') });
  } finally {
    writeRunSummary({
      runDir,
      runId,
      profile,
      k6ExitCode,
      cleanupExitCode: null,
      meta: {
        overrides: Object.fromEntries(OVERRIDE_VARS.filter((name) => env[name]).map((name) => [name, env[name]])),
        targetHost: target.hostname,
        targetEnv: target.targetEnv,
        k6Image,
        startedAt,
        fixtures: { mode: 'external', note: EXTERNAL_FIXTURES_NOTE },
      },
    });
    console.log(`\nRECORDATORIO: ejecuta el cleanup del Job de fixtures para la corrida ${runId}, también si k6 falló:`);
    console.log(`  gcloud run jobs execute <job-de-fixtures> --region=<region> --args='cleanup,--run-id=${runId}' --wait`);
  }
  if (k6ExitCode !== 0) throw new RunError(`k6 terminó con código ${k6ExitCode}.`);
}

function gitCommit() {
  try {
    const head = readFileSync(path.join(REPO_DIR, '.git', 'HEAD'), 'utf8').trim();
    if (!head.startsWith('ref: ')) return head.slice(0, 12);
    const ref = head.slice(5);
    const refFile = path.join(REPO_DIR, '.git', ref);
    if (existsSync(refFile)) return readFileSync(refFile, 'utf8').trim().slice(0, 12);
    const packed = readFileSync(path.join(REPO_DIR, '.git', 'packed-refs'), 'utf8');
    return packed.split('\n').find((line) => line.endsWith(` ${ref}`))?.slice(0, 12) ?? null;
  } catch {
    return null;
  }
}

async function main() {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: {
      profile: { type: 'string' },
      'run-id': { type: 'string' },
      'dry-run': { type: 'boolean' },
      'external-fixtures': { type: 'boolean' },
      manifest: { type: 'string' },
    },
    strict: true,
  });
  if (!values.profile) {
    throw new RunError('Uso: node Fase3/load/run-profile.mjs --profile <perfil.json> [--run-id <id>] [--dry-run] [--external-fixtures --manifest <ruta>]');
  }

  // 1. Perfil y salvaguarda: si algo falla aquí no se crea ningún dato.
  const profile = applyOverrides(parseProfile(readFileSync(path.resolve(values.profile), 'utf8')), env);
  const iterations = Number(profile.stock?.throughputIterations);
  if (!Number.isInteger(iterations) || iterations < 1) {
    throw new RunError(`El perfil ${profile.id} necesita stock.throughputIterations (entero positivo) para dimensionar el stock.`);
  }
  const decisionWaitMax = secondsVar('LOAD_DECISION_WAIT_MAX_S', DEFAULT_DECISION_WAIT_MAX_SECONDS);
  const decisionPoll = secondsVar('LOAD_DECISION_POLL_S', 10);
  const plan = planRun(profile, { decisionWaitMaxSeconds: decisionWaitMax });
  if (values['dry-run']) {
    console.log(planText(plan));
    return;
  }
  for (const warning of plan.warnings) console.warn(`AVISO: ${warning}`);
  if (values['external-fixtures']) {
    await runExternal({ values, profile });
    return;
  }
  if (values.manifest) throw new RunError('--manifest solo se usa con --external-fixtures.');
  const db = createDb(env);
  const target = assertSafeTarget(env, { extraHosts: db.dbHost ? [db.dbHost] : [] });
  for (const name of ['LOAD_STOCK_PASSWORD', 'LOAD_CLIENT_PASSWORD']) {
    if (!env[name]) throw new RunError(`Falta ${name} en el entorno.`);
  }
  const runId = assertRunId(values['run-id'] ?? makeRunId());
  const runDir = path.join(runsDir(env), runId);
  if (existsSync(runDir)) throw new RunError(`Ya existe ${runDir}: usa otro run-id.`);
  const k6Image = env.LOAD_K6_IMAGE?.trim() || DEFAULT_K6_IMAGE;
  const k6Target = k6TargetUrl(target.targetUrl, env.LOAD_K6_TARGET_URL?.trim());
  const overrides = Object.fromEntries(OVERRIDE_VARS.filter((name) => env[name]).map((name) => [name, env[name]]));

  const startedAt = new Date().toISOString();
  console.log(`Perfil ${profile.id} — corrida ${runId} contra ${target.hostname} (${target.targetEnv}).`);
  console.log(`Escenario k6: ${JSON.stringify(buildScenario(profile))}`);

  let interrupted = false;
  process.on('SIGINT', () => {
    // La limpieza del finally debe correr igual: no se sale de inmediato.
    interrupted = true;
    console.error('Interrupción recibida: se termina el paso actual y se ejecuta la limpieza.');
  });

  let k6ExitCode = null;
  let cleanupExitCode = null;
  let decisions = null;
  let verification = null;
  let runtimeConfig = null;
  let outbox = null;
  try {
    // 2. Fixtures del run.
    const prepareArgs = [
      path.join(LOAD_DIR, 'fixtures', 'prepare.mjs'), '--run-id', runId,
      '--users', String(profile.users),
      '--throughput-iterations', String(iterations),
      '--quantity', String(profile.quantity),
    ];
    if (profile.stock?.contentionStock) prepareArgs.push('--contention-stock', String(profile.stock.contentionStock));
    if (plan.creditUsers > 0) {
      prepareArgs.push('--credit-users', String(plan.creditUsers), '--credit-warmup', String(warmupCheckouts(profile)));
    }
    const prepareCode = await run(process.execPath, prepareArgs);
    if (prepareCode !== 0) throw new RunError(`prepare.mjs terminó con código ${prepareCode}; no se ejecuta k6.`);
    if (interrupted) throw new RunError('Interrumpido antes de k6.');

    // 3. k6 en Docker. El perfil efectivo (con overrides) queda en la carpeta del run.
    mkdirSync(runDir, { recursive: true });
    writeFileSync(path.join(runDir, 'profile.json'), `${JSON.stringify(profile, null, 2)}\n`);
    k6ExitCode = await run('docker', buildK6Args({ runId, runDir, k6Target, k6Image }), { logFile: path.join(runDir, 'k6.log') });

    // 4. Decisiones de crédito: llegan minutos después de k6 (barrido de
    //    recuperación, 25 por minuto). Se esperan antes de verificar y limpiar.
    //    Un fallo aquí se registra y no impide la limpieza.
    if (plan.creditUsers > 0) {
      try {
        const wait = await waitDecisions(db, runId, {
          maxSeconds: decisionWaitMax, pollSeconds: decisionPoll, log: (line) => console.log(line), shouldStop: () => interrupted,
        });
        decisions = buildDecisionReport(wait, decisionDetails(db, runId));
        console.log(`  decisiones: ${decisions.decided}/${decisions.creditOrders} decididas tras ${decisions.waitedSeconds} s; sin decidir: ${decisions.undecided}${decisions.timedOut ? ' (tope alcanzado)' : ''}; ${JSON.stringify(decisions.byDecision)}`);
      } catch (error) {
        decisions = { error: redact(error.message, secrets()) };
        console.error(`No se pudieron medir las decisiones de crédito: ${decisions.error}`);
      }
    }

    // 5. Verificación de consistencia (C1 a C12), con los datos aún en la base.
    try {
      const exportFile = path.join(runDir, 'k6-summary.json');
      const exported = existsSync(exportFile) ? JSON.parse(readFileSync(exportFile, 'utf8')) : null;
      verification = runVerify(db, { runId, manifest: readManifest(runId, env), exported });
      console.log(verifyText(verification));
    } catch (error) {
      verification = { error: redact(error.message, secrets()) };
      console.error(`No se pudo ejecutar la verificación: ${verification.error}`);
    }

    // 6. Configuración efectiva y backlog del outbox, antes de limpiar.
    try {
      runtimeConfig = readRuntimeConfig(env);
    } catch (error) {
      runtimeConfig = { available: false, reason: redact(error.message, secrets()) };
    }
    try {
      outbox = outboxBacklog(db, runId);
    } catch (error) {
      outbox = { error: redact(error.message, secrets()) };
    }
  } finally {
    // 7. Limpieza siempre, incluso si prepare, k6 o verify fallaron o hubo interrupción.
    mkdirSync(runDir, { recursive: true });
    cleanupExitCode = await run(process.execPath, [path.join(LOAD_DIR, 'fixtures', 'cleanup.mjs'), '--run-id', runId], {
      logFile: path.join(runDir, 'cleanup.log'),
    });

    // 8. Resumen (aunque k6 no haya llegado a correr).
    writeRunSummary({
      runDir,
      runId,
      profile,
      k6ExitCode,
      cleanupExitCode,
      meta: {
        overrides,
        targetHost: target.hostname,
        targetEnv: target.targetEnv,
        k6Image,
        startedAt,
        decisions,
        verification,
        runtimeConfig,
        outbox,
        fixtures: { mode: 'local' },
      },
    });
  }

  if (k6ExitCode !== 0) throw new RunError(`k6 terminó con código ${k6ExitCode}.`);
  if (verification?.error) throw new RunError(`No se pudo ejecutar la verificación de consistencia: ${verification.error}`);
  if (verification?.failed) {
    const failed = verification.checks.filter((item) => item.result === 'FALLA').map((item) => item.id).join(', ');
    throw new RunError(`Verificación de consistencia: ${verification.failed} chequeo(s) en FALLA (${failed}); ver el resumen.`);
  }
  if (cleanupExitCode !== 0) throw new RunError(`cleanup.mjs terminó con código ${cleanupExitCode}; revisa ${path.join(runDir, 'cleanup.log')}.`);
}

main().catch((error) => {
  const known = [RunError, ProfileError, GuardError, DbError, PlanError, ManifestError].some((type) => error instanceof type);
  console.error(redact(known ? error.message : error.stack, secrets()));
  process.exitCode = 1;
});
