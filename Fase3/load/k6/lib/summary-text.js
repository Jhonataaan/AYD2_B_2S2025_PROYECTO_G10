/**
 * Resumen de fin de corrida para handleSummary() de k6.
 *
 * No se usa --summary-export: ese export incluye setup_data, y ahí viajan los
 * access tokens de las sesiones abiertas en setup(). Aquí solo salen métricas
 * y estado. Módulo puro (sin APIs de k6): se prueba con node:test.
 */

/** Datos exportables del resumen de k6: nunca setup_data. */
export function exportableSummary(data) {
  return { metrics: data?.metrics ?? {}, state: data?.state ?? {} };
}

const ms = (value) => (Number.isFinite(value) ? `${value.toFixed(1)}ms` : '—');

/** Texto breve para la consola: latencia por paso y clasificación. */
export function summaryText(data) {
  const metrics = data?.metrics ?? {};
  const value = (name, key) => metrics[name]?.values?.[key];
  const lines = ['', 'Resumen de la corrida (sin SLO aprobados: no se declara éxito)'];
  lines.push(`  iteraciones: ${value('iterations', 'count') ?? 0}  peticiones: ${value('http_reqs', 'count') ?? 0}`);
  for (const name of Object.keys(metrics).filter((key) => /^step_[a-z_]+_duration$/.test(key)).sort()) {
    const step = name.slice('step_'.length, -'_duration'.length);
    lines.push(
      `  ${step.padEnd(18)} n=${String(value(name, 'count') ?? 0).padStart(6)}  p50=${ms(value(name, 'med'))}  `
        + `p95=${ms(value(name, 'p(95)'))}  p99=${ms(value(name, 'p(99)'))}  max=${ms(value(name, 'max'))}`,
    );
  }
  for (const name of [
    'iterations_credit', 'iterations_traditional', 'dropped_iterations', 'technical_errors', 'valid_rejections',
    'dependency_unavailable', 'purchase_steps_ok', 'session_renewals',
  ]) {
    lines.push(`  ${name}: ${value(name, 'count') ?? 0}`);
  }
  for (const name of Object.keys(metrics).filter((key) => key.includes('{reason:')).sort()) {
    const count = value(name, 'count') ?? 0;
    if (count > 0) lines.push(`    ${name}: ${count}`);
  }
  return `${lines.join('\n')}\n`;
}
