/**
 * Resumen de una corrida de carga a partir del export de k6 (--summary-export).
 * Módulo puro: sin red, sin base y sin k6; se prueba con node:test.
 *
 * El resumen no declara éxito: mientras no haya SLO aprobados solo presenta
 * las cifras (contrato de carga, sección 2).
 */
import { STEPS } from '../k6/lib/classify.js';

const round = (value) => (Number.isFinite(value) ? Math.round(value * 10) / 10 : null);

/**
 * Valores de una métrica. Admite el formato de handleSummary ({ values: {...} })
 * y el plano de --summary-export.
 */
function metric(exported, name) {
  const value = exported?.metrics?.[name];
  return value ? (value.values ?? value) : null;
}

function count(exported, name) {
  // k6 omite del export los contadores sin muestras: equivalen a 0.
  return metric(exported, name)?.count ?? 0;
}

/** Latencia por paso (ms) desde las Trends step_<paso>_duration. */
export function stepTable(exported) {
  return STEPS.map((step) => {
    const trend = metric(exported, `step_${step}_duration`);
    return {
      step,
      count: trend?.count ?? 0,
      p50: round(trend?.med),
      p95: round(trend?.['p(95)']),
      p99: round(trend?.['p(99)']),
      max: round(trend?.max),
      technicalErrors: count(exported, `technical_errors_${step}`),
    };
  }).filter((row) => row.count > 0 || row.technicalErrors > 0);
}

/**
 * Desglose por motivo de las submétricas de observación (name{reason:x}).
 * Solo existen las que main.js declara; los motivos técnicos imprevistos se
 * ven en el log de k6 ("[error técnico] paso=... motivo=...").
 */
export function reasonBreakdown(exported) {
  const rows = [];
  for (const name of Object.keys(exported?.metrics ?? {})) {
    const match = /^(valid_rejections|dependency_unavailable|technical_errors)\{reason:([a-z0-9_]+)\}$/.exec(name);
    const total = metric(exported, name)?.count ?? 0;
    if (match && total > 0) rows.push({ category: match[1], reason: match[2], count: total });
  }
  return rows.sort((a, b) => a.category.localeCompare(b.category) || a.reason.localeCompare(b.reason));
}

export function buildSummary({ profile, runId, exported, k6ExitCode, cleanupExitCode, meta = {} }) {
  const iterations = metric(exported, 'iterations');
  const httpReqs = metric(exported, 'http_reqs');
  const totals = {
    technicalErrors: count(exported, 'technical_errors'),
    validRejections: count(exported, 'valid_rejections'),
    dependencyUnavailable: count(exported, 'dependency_unavailable'),
    purchaseStepsOk: count(exported, 'purchase_steps_ok'),
    sessionRenewals: count(exported, 'session_renewals'),
    creditIterations: count(exported, 'iterations_credit'),
    traditionalIterations: count(exported, 'iterations_traditional'),
    // Modelos abiertos: iteraciones que k6 no pudo iniciar por falta de VUs.
    droppedIterations: count(exported, 'dropped_iterations'),
  };
  return {
    schemaVersion: 1,
    runId,
    profile: {
      id: profile.id,
      objective: profile.objective ?? null,
      status: profile.status ?? 'por aprobar',
      executor: profile.executor,
      k6Executor: meta.k6Executor ?? profile.executor,
      maxVus: meta.maxVus ?? null,
      plannedSeconds: meta.plannedSeconds ?? null,
      creditRatio: profile.creditRatio,
      thinkTimeMs: profile.thinkTimeMs,
      overrides: meta.overrides ?? {},
    },
    environment: {
      targetHost: meta.targetHost ?? null,
      targetEnv: meta.targetEnv ?? null,
      commit: meta.commit ?? null,
      k6Image: meta.k6Image ?? null,
      command: meta.command ?? null,
      startedAt: meta.startedAt ?? null,
      finishedAt: meta.finishedAt ?? null,
    },
    exitCodes: { k6: k6ExitCode, cleanup: cleanupExitCode },
    fixtures: meta.fixtures ?? { mode: 'local' },
    runtimeConfig: meta.runtimeConfig ?? null,
    decisions: meta.decisions ?? null,
    verification: meta.verification ?? null,
    outbox: meta.outbox ?? null,
    iterations: { count: iterations?.count ?? 0, perSecond: round(iterations?.rate) },
    httpRequests: { count: httpReqs?.count ?? 0, perSecond: round(httpReqs?.rate) },
    totals,
    steps: stepTable(exported),
    reasons: reasonBreakdown(exported),
    verdict: 'Sin SLO aprobados: este resumen presenta cifras y no declara éxito.',
  };
}

const cell = (value) => (value === null || value === undefined ? '—' : String(value));

function verificationLines(summary) {
  const verification = summary.verification;
  if (summary.fixtures?.mode === 'external') {
    return ['## Verificación de consistencia', '', 'No ejecutada: fixtures externos, sin acceso SQL.', ''];
  }
  if (!verification) return [];
  if (verification.error) return ['## Verificación de consistencia', '', `No se pudo ejecutar: ${verification.error}`, ''];
  const lines = [
    `## Verificación de consistencia (C1 a C12): ${verification.failed ? `**${verification.failed} en FALLA**` : 'sin FALLAS'}`,
    '',
    '| Chequeo | Resultado | Qué comprueba | Detalle |',
    '| --- | --- | --- | --- |',
  ];
  for (const item of verification.checks) {
    const result = item.result === 'FALLA' ? '**FALLA**' : item.result;
    lines.push(`| ${item.id} | ${result} | ${item.title} | ${item.detail.replaceAll('|', '/')} |`);
  }
  lines.push('');
  return lines;
}

function decisionLines(decisions) {
  if (!decisions) return [];
  if (decisions.error) return ['## Decisiones de crédito', '', `No se pudieron medir: ${decisions.error}`, ''];
  const lines = [
    '## Decisiones de crédito (SQL)',
    '',
    `- Órdenes de crédito: ${decisions.creditOrders}; decididas: ${decisions.decided}; sin decidir: ${decisions.undecided}${decisions.timedOut ? ' (se alcanzó LOAD_DECISION_WAIT_MAX_S)' : ''}${decisions.interrupted ? ' (espera interrumpida)' : ''}; espera tras k6: ${decisions.waitedSeconds} s.`,
    `- Por decisión: ${JSON.stringify(decisions.byDecision)}; estado de las órdenes: ${JSON.stringify(decisions.byOrderStatus)}.`,
    `- Por decisión y motivo: ${JSON.stringify(decisions.byReason)}.`,
    `- Tiempo hasta la decisión${decisions.truncated ? ' (TRUNCADO: solo las decididas)' : ''}: orden → solicitud p50 ${cell(decisions.orderToApplicationSeconds.p50)} s, p95 ${cell(decisions.orderToApplicationSeconds.p95)} s, máx. ${cell(decisions.orderToApplicationSeconds.max)} s; solicitud → decisión p50 ${cell(decisions.applicationToDecisionSeconds.p50)} s, p95 ${cell(decisions.applicationToDecisionSeconds.p95)} s, máx. ${cell(decisions.applicationToDecisionSeconds.max)} s.`,
    '',
  ];
  return lines;
}

function configLines(config) {
  if (!config) return [];
  if (!config.available) return ['## Configuración efectiva', '', `No disponible: ${config.reason}`, ''];
  const lines = ['## Configuración efectiva', ''];
  for (const [service, variables] of Object.entries(config.services ?? {})) {
    lines.push(`- ${service}: ${variables.error ? variables.error : Object.entries(variables).map(([k, v]) => `${k}=${v}`).join(', ') || '(ninguna)'}`);
  }
  lines.push('');
  return lines;
}

function outboxLines(outbox) {
  if (!outbox) return [];
  if (outbox.error) return ['## Outbox', '', `No se pudo leer: ${outbox.error}`, ''];
  const fmt = (rows) => (rows.length ? rows.map((row) => `${row.job_type} ${row.status}=${row.count}`).join(', ') : 'vacío');
  return [
    `## Outbox al terminar (sin ${outbox.excludedJobType}, que no tiene consumidor)`,
    '',
    `- Jobs de la corrida: ${fmt(outbox.run)}.`,
    `- Backlog global (estado distinto de SUCCESS): ${fmt(outbox.globalNotSuccess)}.`,
    '',
  ];
}

export function summaryMarkdown(summary) {
  const lines = [
    `# Corrida ${summary.runId} — ${summary.profile.id}`,
    '',
    `${summary.profile.objective ?? ''} (estado del perfil: ${summary.profile.status}).`,
    '',
    `- Executor: ${summary.profile.executor}${summary.profile.k6Executor !== summary.profile.executor ? ` (k6 lo ejecuta como ${summary.profile.k6Executor})` : ''}; VUs máximos: ${cell(summary.profile.maxVus)}; duración planificada: ${cell(summary.profile.plannedSeconds)} s; think time: ${summary.profile.thinkTimeMs} ms; crédito: ${summary.profile.creditRatio}.`,
    `- Overrides: ${Object.keys(summary.profile.overrides).length ? Object.entries(summary.profile.overrides).map(([k, v]) => `${k}=${v}`).join(', ') : 'ninguno'}.`,
    `- Comando: \`${cell(summary.environment.command)}\``,
    `- Destino: ${cell(summary.environment.targetHost)} (${cell(summary.environment.targetEnv)}); commit ${cell(summary.environment.commit)}; k6 ${cell(summary.environment.k6Image)}.`,
    `- Inicio ${cell(summary.environment.startedAt)}; fin ${cell(summary.environment.finishedAt)}.`,
    `- Códigos de salida: k6 ${cell(summary.exitCodes.k6)}, cleanup ${cell(summary.exitCodes.cleanup)}.`,
    `- Iteraciones: ${summary.iterations.count} (${cell(summary.iterations.perSecond)}/s; crédito ${summary.totals.creditIterations}, tradicional ${summary.totals.traditionalIterations}; descartadas por falta de VUs ${summary.totals.droppedIterations}); peticiones HTTP: ${summary.httpRequests.count} (${cell(summary.httpRequests.perSecond)}/s).`,
    '',
    '## Clasificación',
    '',
    '| Errores técnicos | Rechazos válidos | Dependencia no disponible | Pasos de compra correctos | Renovaciones de sesión |',
    '| --- | --- | --- | --- | --- |',
    `| ${summary.totals.technicalErrors} | ${summary.totals.validRejections} | ${summary.totals.dependencyUnavailable} | ${summary.totals.purchaseStepsOk} | ${summary.totals.sessionRenewals} |`,
    '',
  ];
  if (summary.reasons.length) {
    lines.push('| Categoría | Motivo | Cantidad |', '| --- | --- | --- |');
    for (const row of summary.reasons) lines.push(`| ${row.category} | ${row.reason} | ${row.count} |`);
    lines.push('');
  }
  if (summary.fixtures?.mode === 'external') lines.push(`> **${summary.fixtures.note}**`, '');
  lines.push(...verificationLines(summary), ...decisionLines(summary.decisions), ...configLines(summary.runtimeConfig), ...outboxLines(summary.outbox));
  lines.push(
    '## Latencia por paso (ms)',
    '',
    '| Paso | Peticiones | p50 | p95 | p99 | Máx. | Errores técnicos |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...summary.steps.map((row) => `| ${row.step} | ${row.count} | ${cell(row.p50)} | ${cell(row.p95)} | ${cell(row.p99)} | ${cell(row.max)} | ${row.technicalErrors} |`),
    '',
    `> ${summary.verdict}`,
    '',
  );
  return lines.join('\n');
}
