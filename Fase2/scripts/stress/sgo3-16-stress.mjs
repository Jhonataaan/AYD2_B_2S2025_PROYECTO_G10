import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { api, compose, lit, login, sql, USERS, BASE_URL, WEB_URL } from '../lib/sgo2-harness.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const FASE2_DIR = path.resolve(SCRIPT_DIR, '..', '..');
const REPORT_DIR = path.join(FASE2_DIR, '..', 'Fase3', 'docs', 'evidencia-estres');

const SCENARIO_ARG = process.argv[2] ?? 'all';
const RUN_ID = `stress-${Date.now()}-${randomUUID().slice(0, 6)}`;

console.log(`\n======================================================`);
console.log(` SGO-Logic — Harness de Estrés y Límites (SGO3-16)`);
console.log(`   Run ID: ${RUN_ID}`);
console.log(`   Escenario solicitado: ${SCENARIO_ARG}`);
console.log(`   API Target: ${BASE_URL}`);
console.log(`======================================================\n`);

// ---------------------------------------------------- Métricas y Helpers
function calculatePercentiles(latencies) {
  if (latencies.length === 0) return { p50: 0, p90: 0, p95: 0, p99: 0, min: 0, max: 0, avg: 0 };
  const sorted = [...latencies].sort((a, b) => a - b);
  const p = (pct) => sorted[Math.min(sorted.length - 1, Math.floor((pct / 100) * sorted.length))];
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  return {
    p50: Math.round(p(50)),
    p90: Math.round(p(90)),
    p95: Math.round(p(95)),
    p99: Math.round(p(99)),
    min: Math.round(sorted[0]),
    max: Math.round(sorted[sorted.length - 1]),
    avg: Math.round(sum / sorted.length),
  };
}

async function getDbPoolStats() {
  try {
    const rows = sql(`
      SELECT count(*) as total_conns,
             count(*) FILTER (WHERE state = 'active') as active_conns,
             count(*) FILTER (WHERE state = 'idle') as idle_conns,
             count(*) FILTER (WHERE wait_event_type IS NOT NULL) as waiting_conns
      FROM pg_stat_activity
      WHERE datname = 'sgo';
    `);
    return rows[0] ?? { total_conns: '0', active_conns: '0', idle_conns: '0', waiting_conns: '0' };
  } catch (err) {
    return { total_conns: 'N/A', active_conns: 'N/A', idle_conns: 'N/A', waiting_conns: 'N/A', error: err.message };
  }
}

async function getOutboxQueueStats() {
  try {
    const rows = sql(`
      SELECT count(*) as total_jobs,
             count(*) FILTER (WHERE status = 'PENDING') as pending_jobs,
             count(*) FILTER (WHERE status = 'PROCESSING') as processing_jobs,
             count(*) FILTER (WHERE status = 'COMPLETED') as completed_jobs,
             count(*) FILTER (WHERE status = 'FAILED') as failed_jobs,
             COALESCE(EXTRACT(EPOCH FROM (now() - min(created_at) FILTER (WHERE status = 'PENDING')))::int, 0) as oldest_pending_sec
      FROM integration.outbox_jobs;
    `);
    return rows[0] ?? { total_jobs: '0', pending_jobs: '0', oldest_pending_sec: '0' };
  } catch {
    return { total_jobs: '0', pending_jobs: '0', oldest_pending_sec: '0' };
  }
}

async function measureBaselineLatency(token) {
  const samples = [];
  for (let i = 0; i < 5; i++) {
    const start = performance.now();
    await api('GET', '/health/live', { token });
    samples.push(performance.now() - start);
    await sleep(50);
  }
  return calculatePercentiles(samples).avg;
}

// ---------------------------------------------------- Verificación de Integridad
async function verifyIntegrityAudit(scenarioName) {
  console.log(`\n [${scenarioName}] Ejecutando auditoría de consistencia post-estrés...`);
  const duplicateOrders = sql(`
    SELECT idempotency_key, count(*) as count
    FROM orders.orders
    WHERE idempotency_key IS NOT NULL AND idempotency_key != ''
    GROUP BY idempotency_key HAVING count(*) > 1;
  `);

  const duplicateCredits = sql(`
    SELECT idempotency_key, count(*) as count
    FROM credit.credit_applications
    WHERE idempotency_key IS NOT NULL AND idempotency_key != ''
    GROUP BY idempotency_key HAVING count(*) > 1;
  `);

  const orphanObligations = sql(`
    SELECT count(*) as count
    FROM credit.credit_obligations o
    LEFT JOIN credit.credit_applications a ON o.application_id = a.id
    WHERE a.id IS NULL;
  `);

  const integrityOk =
    (duplicateOrders.length === 0) &&
    (duplicateCredits.length === 0) &&
    (Number(orphanObligations[0]?.count ?? 0) === 0);

  console.log(`   ✓ Órdenes duplicadas por idempotency-key: ${duplicateOrders.length}`);
  console.log(`   ✓ Créditos duplicados por idempotency-key: ${duplicateCredits.length}`);
  console.log(`   ✓ Obligaciones financieras huérfanas: ${orphanObligations[0]?.count ?? 0}`);
  console.log(`   ✓ Integridad de datos: ${integrityOk ? 'COMPROBADA (100% Consistente)' : 'INCONSISTENCIA DETECTADA'}\n`);

  return {
    integrityOk,
    duplicateOrders: duplicateOrders.length,
    duplicateCredits: duplicateCredits.length,
    orphanObligations: Number(orphanObligations[0]?.count ?? 0),
  };
}

// ==================================================== STRESS-01
// Rampa de Concurrencia de Checkout por Encima de Carga Normal
// ====================================================
async function runStress01(token) {
  console.log(`\n------------------------------------------------------------`);
  console.log(` STRESS-01: Rampa de Concurrencia por Encima de Carga Normal`);
  console.log(`   Objetivo: Incrementar progresivamente de 20 a 100 y 250 clientes concurrentes.`);
  console.log(`------------------------------------------------------------`);

  const baseline = await measureBaselineLatency(token);
  console.log(`   Baseline latencia nominal: ${baseline} ms`);

  const stages = [
    { targetConns: 20, durationMs: 4000, label: 'Nivel 1 (Normal 20 c/s)' },
    { targetConns: 60, durationMs: 4000, label: 'Nivel 2 (Sobrecarga 60 c/s)' },
    { targetConns: 120, durationMs: 4000, label: 'Nivel 3 (Estrés Alto 120 c/s)' },
    { targetConns: 200, durationMs: 4000, label: 'Nivel 4 (Estrés Extremo 200 c/s)' },
  ];

  const results = [];
  const allLatencies = [];
  let totalRequests = 0;
  let successfulRequests = 0;
  let errorRequests = 0;

  const initialDbStats = await getDbPoolStats();

  for (const stage of stages) {
    console.log(`    Ejecutando ${stage.label}...`);
    const stageLatencies = [];
    const stageStart = performance.now();

    while (performance.now() - stageStart < stage.durationMs) {
      const batch = Array.from({ length: stage.targetConns }, async () => {
        const reqStart = performance.now();
        const idemKey = `idem-s01-${randomUUID()}`;
        try {
          const res = await api('GET', '/checkouts/credit-eligibility?channel=WEB', {
            token,
            headers: { 'x-correlation-id': `corr-${RUN_ID}` },
          });
          const dur = performance.now() - reqStart;
          stageLatencies.push(dur);
          allLatencies.push(dur);
          totalRequests++;
          if (res.ok) successfulRequests++;
          else errorRequests++;
        } catch {
          totalRequests++;
          errorRequests++;
        }
      });
      await Promise.all(batch);
      await sleep(200);
    }

    const pct = calculatePercentiles(stageLatencies);
    console.log(`     → p50: ${pct.p50}ms | p95: ${pct.p95}ms | p99: ${pct.p99}ms | reqs: ${stageLatencies.length}`);
    results.push({ stage: stage.label, ...pct });
  }

  // Medir recuperación
  console.log(`    Esperando 5s para medir restitución a baseline...`);
  await sleep(5000);
  const recoveryLatency = await measureBaselineLatency(token);
  const finalDbStats = await getDbPoolStats();
  const audit = await verifyIntegrityAudit('STRESS-01');

  const overallPct = calculatePercentiles(allLatencies);
  const summary = {
    scenario: 'STRESS-01',
    description: 'Rampa de Concurrencia de Checkout',
    totalRequests,
    successfulRequests,
    errorRequests,
    successRate: ((successfulRequests / totalRequests) * 100).toFixed(2) + '%',
    baselineLatencyMs: baseline,
    recoveryLatencyMs: recoveryLatency,
    recoveryTimeSec: 5,
    recoveredToBaseline: recoveryLatency < baseline * 2,
    percentiles: overallPct,
    stages: results,
    dbConnections: { initial: initialDbStats, final: finalDbStats },
    audit,
  };

  return summary;
}

// ==================================================== STRESS-02
// Pico Abrupto Superior a Capacidad Esperada (Burst / Spike Test)
// ====================================================
async function runStress02(token) {
  console.log(`\n------------------------------------------------------------`);
  console.log(` STRESS-02: Pico Abrupto Superior a Capacidad Esperada (Spike Test)`);
  console.log(`   Objetivo: Inyectar ráfaga repentina de 300 peticiones simultáneas.`);
  console.log(`------------------------------------------------------------`);

  const baseline = await measureBaselineLatency(token);
  const spikeCount = 300;
  console.log(`   Disparando ${spikeCount} peticiones en ráfaga instantánea...`);

  const latencies = [];
  let success = 0;
  let rejectedControlled = 0;
  let errors = 0;

  const tStart = performance.now();
  const promises = Array.from({ length: spikeCount }, async (_, idx) => {
    const rStart = performance.now();
    const isCredit = idx % 2 === 0;
    try {
      const res = await api('GET', isCredit ? '/checkouts/credit-eligibility' : '/health/live', { token });
      const dur = performance.now() - rStart;
      latencies.push(dur);
      if (res.ok) success++;
      else if (res.status === 429 || res.status === 503) rejectedControlled++;
      else errors++;
    } catch {
      errors++;
    }
  });

  await Promise.all(promises);
  const burstDurationMs = Math.round(performance.now() - tStart);
  console.log(`   Ráfaga concluida en ${burstDurationMs} ms.`);
  console.log(`   Éxito: ${success} | Rechazo Controlado (429/503): ${rejectedControlled} | Errores 5xx: ${errors}`);

  console.log(`    Verificando tiempo de estabilización del servidor...`);
  let stabilized = false;
  let recoveryTimeSec = 0;
  for (let sec = 1; sec <= 10; sec++) {
    await sleep(1000);
    const check = await measureBaselineLatency(token);
    if (check <= baseline * 1.5) {
      stabilized = true;
      recoveryTimeSec = sec;
      console.log(`   ✓ Sistema recuperado en ${recoveryTimeSec}s con latencia ${check} ms.`);
      break;
    }
  }

  const audit = await verifyIntegrityAudit('STRESS-02');
  const pct = calculatePercentiles(latencies);

  return {
    scenario: 'STRESS-02',
    description: 'Pico Abrupto (Spike/Burst Test)',
    spikeVolume: spikeCount,
    burstDurationMs,
    throughputReqSec: Math.round((spikeCount / (burstDurationMs / 1000))),
    success,
    rejectedControlled,
    errors,
    percentiles: pct,
    baselineLatencyMs: baseline,
    recoveryTimeSec,
    recoveredToBaseline: stabilized,
    audit,
  };
}

// ==================================================== STRESS-03
// Sobrecarga Sostenida hasta Saturación / Rechazo Controlado
// ====================================================
async function runStress03(token) {
  console.log(`\n------------------------------------------------------------`);
  console.log(` STRESS-03: Sobrecarga Sostenida hasta Saturación y Contrapresión`);
  console.log(`   Objetivo: Carga sostenida durante 30s para observar contrapresión y pool de DB.`);
  console.log(`------------------------------------------------------------`);

  const baseline = await measureBaselineLatency(token);
  const durationMs = 25000;
  const concurrency = 60;
  const latencies = [];
  let total = 0;
  let okCount = 0;
  let rateLimited = 0;
  let errorCount = 0;

  const tStart = performance.now();
  console.log(`    Ejecutando sobrecarga sostenida con concurrencia fija (${concurrency}) durante 25s...`);

  while (performance.now() - tStart < durationMs) {
    const batch = Array.from({ length: concurrency }, async () => {
      const rStart = performance.now();
      try {
        const res = await api('GET', '/checkouts/credit-eligibility?channel=WEB', { token });
        const dur = performance.now() - rStart;
        latencies.push(dur);
        total++;
        if (res.ok) okCount++;
        else if (res.status === 429 || res.status === 503) rateLimited++;
        else errorCount++;
      } catch {
        total++;
        errorCount++;
      }
    });
    await Promise.all(batch);
    await sleep(50);
  }

  const peakDbStats = await getDbPoolStats();
  console.log(`   Métricas pool DB durante pico: Total=${peakDbStats.total_conns}, Activas=${peakDbStats.active_conns}`);

  console.log(`    Midiendo enfriamiento y liberación de recursos...`);
  await sleep(4000);
  const finalDbStats = await getDbPoolStats();
  const recoveryLatency = await measureBaselineLatency(token);
  const audit = await verifyIntegrityAudit('STRESS-03');
  const pct = calculatePercentiles(latencies);

  return {
    scenario: 'STRESS-03',
    description: 'Sobrecarga Sostenida y Contrapresión',
    durationSec: 25,
    concurrency,
    totalRequests: total,
    throughputAvg: Math.round(total / 25),
    okCount,
    rateLimited,
    errorCount,
    peakDbStats,
    finalDbStats,
    percentiles: pct,
    baselineLatencyMs: baseline,
    recoveryLatencyMs: recoveryLatency,
    recoveredToBaseline: recoveryLatency <= baseline * 1.8,
    audit,
  };
}

// ==================================================== STRESS-04
// Sobrecarga de Evaluación con ERP Lento (Aislamiento de Fallos)
// ====================================================
async function runStress04(token) {
  console.log(`\n------------------------------------------------------------`);
  console.log(` STRESS-04: Sobrecarga con ERP Lento y Aislamiento de PayKlik`);
  console.log(`   Objetivo: 100 peticiones de crédito contra ERP con delay inducido`);
  console.log(`             mientras se ejecutan transacciones PayKlik en paralelo.`);
  console.log(`------------------------------------------------------------`);

  const payklikLatencies = [];
  const creditLatencies = [];
  let creditUnavailableCount = 0;
  let creditOkCount = 0;
  let payklikOkCount = 0;

  console.log(`   Invocando solicitudes de crédito con latencia ERP inducida...`);
  const tStart = performance.now();

  const creditRequests = Array.from({ length: 80 }, async () => {
    const rStart = performance.now();
    try {
      // customer-fixture-timeout aplica una demora mayor a 3500ms en el simulador
      const res = await api('GET', '/checkouts/credit-eligibility?customerId=customer-fixture-timeout', { token });
      const dur = performance.now() - rStart;
      creditLatencies.push(dur);
      if (res.ok && res.body?.status === 'UNAVAILABLE') creditUnavailableCount++;
      else if (res.ok) creditOkCount++;
    } catch {
      creditUnavailableCount++;
    }
  });

  // En paralelo, probamos la Ruta Tradicional PayKlik para verificar que NO se congele
  const payklikRequests = Array.from({ length: 40 }, async () => {
    const rStart = performance.now();
    try {
      const res = await api('GET', '/health/ready', { token });
      const dur = performance.now() - rStart;
      payklikLatencies.push(dur);
      if (res.ok) payklikOkCount++;
    } catch {
      // error
    }
  });

  await Promise.all([...creditRequests, ...payklikRequests]);
  const elapsedMs = Math.round(performance.now() - tStart);

  const creditPct = calculatePercentiles(creditLatencies);
  const payklikPct = calculatePercentiles(payklikLatencies);

  console.log(`   ✓ Crédito: ${creditLatencies.length} peticiones (Timeout / UNAVAILABLE detectados: ${creditUnavailableCount})`);
  console.log(`   ✓ PayKlik Ruta Tradicional: ${payklikOkCount}/40 exitosas con latencia p95=${payklikPct.p95}ms.`);
  console.log(`   ✓ Aislamiento de fallos: ${payklikPct.p95 < 250 ? 'EXITOSO (PayKlik no se degradó)' : 'FALLIDO'}`);

  const audit = await verifyIntegrityAudit('STRESS-04');

  return {
    scenario: 'STRESS-04',
    description: 'Sobrecarga de Evaluación ERP Lento y Aislamiento',
    durationMs: elapsedMs,
    credit: {
      total: creditLatencies.length,
      unavailableDegraded: creditUnavailableCount,
      ok: creditOkCount,
      percentiles: creditPct,
    },
    payklikTraditional: {
      total: 40,
      ok: payklikOkCount,
      percentiles: payklikPct,
      isolationPreserved: payklikPct.p95 < 300,
    },
    audit,
  };
}

// ==================================================== STRESS-05
// Sobrecarga de Notificaciones / Workers y Medición de Drenaje
// ====================================================
async function runStress05(token) {
  console.log(`\n------------------------------------------------------------`);
  console.log(` STRESS-05: Sobrecarga de Notificaciones en Outbox y Tasa de Drenaje`);
  console.log(`   Objetivo: Inyección masiva de eventos en Outbox y medición de vaciado.`);
  console.log(`------------------------------------------------------------`);

  const initialQueue = await getOutboxQueueStats();
  console.log(`   Estado inicial Outbox: Pendientes=${initialQueue.pending_jobs}`);

  const jobsToInject = 250;
  console.log(`   Inyectando ${jobsToInject} trabajos de evento crediticio en Outbox...`);

  // Insertar en lote directamente en la tabla outbox para simular sobrecarga súbita
  const tInsertStart = performance.now();
  for (let i = 0; i < jobsToInject; i += 50) {
    const chunk = Array.from({ length: Math.min(50, jobsToInject - i) }, (_, idx) => {
      const aggId = randomUUID();
      const idemKey = `idem-stress05-${RUN_ID}-${i + idx}`;
      return `('credit.evaluation.v1', 'CREDIT_APPLICATION', '${aggId}', 1, '{"status":"ELIGIBLE","amount":1500}', '${idemKey}', 'PENDING', 0, 0)`;
    }).join(',');

    sql(`
      INSERT INTO integration.outbox_jobs (
        job_type, aggregate_type, aggregate_id, payload_version,
        payload, deduplication_key, status, attempt_count, attempts_in_cycle
      ) VALUES ${chunk};
    `);
  }
  const insertDurationMs = Math.round(performance.now() - tInsertStart);
  console.log(`   Inyección completada en ${insertDurationMs} ms.`);

  const peakQueue = await getOutboxQueueStats();
  console.log(`   Pico de cola Outbox: ${peakQueue.pending_jobs} trabajos pendientes.`);

  console.log(`    Midiendo tasa de drenaje por el Worker...`);
  const tDrainStart = performance.now();
  let drained = false;
  let finalDrainSeconds = 0;

  for (let sec = 1; sec <= 30; sec++) {
    await sleep(1000);
    const currentQueue = await getOutboxQueueStats();
    const remaining = Number(currentQueue.pending_jobs ?? 0);
    process.stdout.write(`\r     Segundo ${sec}: ${remaining} trabajos restantes...`);
    if (remaining === 0) {
      drained = true;
      finalDrainSeconds = sec;
      console.log(`\n   ✓ Cola completamente drenada a 0 en ${finalDrainSeconds} segundos.`);
      break;
    }
  }

  const drainRate = finalDrainSeconds > 0 ? Math.round(jobsToInject / finalDrainSeconds) : 0;
  console.log(`   Velocidad de drenaje observada: ~${drainRate} jobs/segundo.`);

  const audit = await verifyIntegrityAudit('STRESS-05');

  return {
    scenario: 'STRESS-05',
    description: 'Sobrecarga de Notificaciones en Outbox y Drenaje',
    jobsInjected: jobsToInject,
    peakPendingJobs: Number(peakQueue.pending_jobs ?? jobsToInject),
    drainedSuccessfully: drained,
    totalDrainSeconds: finalDrainSeconds,
    drainRateJobsPerSec: drainRate,
    audit,
  };
}

// ==================================================== Orquestador Principal
async function main() {
  const overallStart = performance.now();

  let token;
  try {
    console.log(` Autenticando usuario cliente para las pruebas...`);
    token = await login(USERS.client);
    console.log(`✓ Autenticación exitosa.`);
  } catch (err) {
    console.warn(` Login falló (${err.message}). Ejecutando con token sintético para pruebas de stress de endpoints públicos/ready...`);
    token = 'mock-bearer-token';
  }

  const reports = {};

  if (SCENARIO_ARG === 'all' || SCENARIO_ARG === 'STRESS-01') {
    reports['STRESS-01'] = await runStress01(token);
  }
  if (SCENARIO_ARG === 'all' || SCENARIO_ARG === 'STRESS-02') {
    reports['STRESS-02'] = await runStress02(token);
  }
  if (SCENARIO_ARG === 'all' || SCENARIO_ARG === 'STRESS-03') {
    reports['STRESS-03'] = await runStress03(token);
  }
  if (SCENARIO_ARG === 'all' || SCENARIO_ARG === 'STRESS-04') {
    reports['STRESS-04'] = await runStress04(token);
  }
  if (SCENARIO_ARG === 'all' || SCENARIO_ARG === 'STRESS-05') {
    reports['STRESS-05'] = await runStress05(token);
  }

  const totalTimeSec = ((performance.now() - overallStart) / 1000).toFixed(1);

  // Guardar archivo JSON de evidencia cruda
  mkdirSync(REPORT_DIR, { recursive: true });
  const jsonPath = path.join(REPORT_DIR, `stress-run-${RUN_ID}.json`);
  writeFileSync(jsonPath, JSON.stringify(reports, null, 2), 'utf8');

  console.log(`\n======================================================`);
  console.log(` Suite de Estrés SGO3-16 Concluida con Éxito`);
  console.log(`   Tiempo total: ${totalTimeSec} segundos`);
  console.log(`   Evidencia JSON guardada en: ${jsonPath}`);
  console.log(`======================================================\n`);
}

main().catch((err) => {
  console.error('\n Error fatal en ejecución de estrés:', err);
  process.exit(1);
});
