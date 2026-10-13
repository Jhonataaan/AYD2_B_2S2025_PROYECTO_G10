// Pruebas de lib/summary.mjs (módulo puro, sin k6 ni red).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSummary, reasonBreakdown, stepTable, summaryMarkdown } from '../lib/summary.mjs';

const exported = {
  metrics: {
    iterations: { count: 40, rate: 0.66 },
    http_reqs: { count: 300, rate: 5 },
    step_cart_add_duration: { count: 40, med: 12.34, 'p(95)': 30.1, 'p(99)': 45.67, max: 50 },
    step_payment_duration: { count: 40, med: 80, 'p(95)': 120, 'p(99)': 150, max: 160 },
    technical_errors: { count: 1 },
    technical_errors_payment: { count: 1 },
    valid_rejections: { count: 2 },
    'valid_rejections{reason:payment_rejected}': { count: 2 },
    'dependency_unavailable{reason:payment_without_result}': { count: 0 },
    purchase_steps_ok: { count: 278 },
  },
};
const profile = { id: 'load-01', objective: 'Baseline', status: 'por aprobar', executor: 'constant-vus', creditRatio: 0, thinkTimeMs: 1000 };

test('stepTable da p50/p95/p99 por paso y omite pasos sin datos', () => {
  const rows = stepTable(exported);
  assert.deepEqual(rows.map((row) => row.step), ['cart_add', 'payment']);
  assert.deepEqual(rows[0], { step: 'cart_add', count: 40, p50: 12.3, p95: 30.1, p99: 45.7, max: 50, technicalErrors: 0 });
  assert.equal(rows[1].technicalErrors, 1);
});

test('reasonBreakdown lista solo motivos con conteo', () => {
  assert.deepEqual(reasonBreakdown(exported), [{ category: 'valid_rejections', reason: 'payment_rejected', count: 2 }]);
});

test('buildSummary trata los contadores ausentes como 0 y no declara éxito', () => {
  const summary = buildSummary({ profile, runId: 'abc123', exported, k6ExitCode: 0, cleanupExitCode: 0 });
  assert.deepEqual(summary.totals, {
    technicalErrors: 1, validRejections: 2, dependencyUnavailable: 0, purchaseStepsOk: 278, sessionRenewals: 0,
    creditIterations: 0, traditionalIterations: 0, droppedIterations: 0,
  });
  assert.match(summary.verdict, /no declara éxito/);
  const markdown = summaryMarkdown(summary);
  assert.match(markdown, /\| cart_add \| 40 \| 12.3 \| 30.1 \| 45.7 \| 50 \| 0 \|/);
});

test('buildSummary funciona sin export de k6 (k6 no llegó a correr)', () => {
  const summary = buildSummary({ profile, runId: 'abc123', exported: null, k6ExitCode: null, cleanupExitCode: 0 });
  assert.equal(summary.iterations.count, 0);
  assert.deepEqual(summary.steps, []);
  assert.match(summaryMarkdown(summary), /k6 —, cleanup 0/);
});

test('buildSummary acepta el formato de handleSummary ({ values })', () => {
  const nested = { metrics: Object.fromEntries(Object.entries(exported.metrics).map(([name, values]) => [name, { type: 'x', values }])) };
  const summary = buildSummary({ profile, runId: 'abc123', exported: nested, k6ExitCode: 0, cleanupExitCode: 0 });
  assert.equal(summary.iterations.count, 40);
  assert.equal(summary.steps[0].p99, 45.7);
  assert.deepEqual(summary.reasons, [{ category: 'valid_rejections', reason: 'payment_rejected', count: 2 }]);
});

test('el resumen incluye decisiones (marcando truncado), configuración efectiva y outbox', () => {
  const summary = buildSummary({
    profile, runId: 'abc123', exported, k6ExitCode: 0, cleanupExitCode: 0,
    meta: {
      decisions: {
        creditOrders: 10, decided: 7, undecided: 3, truncated: true, waitedSeconds: 900, timedOut: true, interrupted: false,
        byDecision: { REJECTED: 7, SIN_SOLICITUD: 3 }, byReason: { 'REJECTED ["INSUFFICIENT_HISTORY"]': 7 },
        byOrderStatus: { PENDING_PAYMENT: 7, CREDIT_PENDING: 3 },
        orderToApplicationSeconds: { p50: 150, p95: 300, max: 320 }, applicationToDecisionSeconds: { p50: 0.6, p95: 1.2, max: 1.5 },
      },
      runtimeConfig: { available: true, services: { worker: { CREDIT_RECOVERY_BATCH_SIZE: '25' }, api: { JWT_ACCESS_TTL_SECONDS: '900' } } },
      outbox: { excludedJobType: 'orders.order-placed.v1', run: [{ job_type: 'erp.customer-sale-registration.v1', status: 'SUCCESS', count: 12 }], globalNotSuccess: [] },
    },
  });
  const markdown = summaryMarkdown(summary);
  assert.match(markdown, /sin decidir: 3 \(se alcanzó LOAD_DECISION_WAIT_MAX_S\)/);
  assert.match(markdown, /TRUNCADO: solo las decididas/);
  assert.match(markdown, /worker: CREDIT_RECOVERY_BATCH_SIZE=25/);
  assert.match(markdown, /sin orders\.order-placed\.v1/);
  assert.match(markdown, /Backlog global \(estado distinto de SUCCESS\): vacío/);
});

test('en modo de fixtures externos el resumen avisa que no hay verificación por SQL', () => {
  const summary = buildSummary({
    profile, runId: 'abc123', exported, k6ExitCode: 0, cleanupExitCode: null,
    meta: { fixtures: { mode: 'external', note: 'Fixtures externos (Cloud Run Job): NO son verificables en este modo' } },
  });
  assert.equal(summary.fixtures.mode, 'external');
  const markdown = summaryMarkdown(summary);
  assert.match(markdown, /Fixtures externos \(Cloud Run Job\): NO son verificables/);
  assert.match(markdown, /cleanup —/);
  assert.equal(buildSummary({ profile, runId: 'abc123', exported, k6ExitCode: 0, cleanupExitCode: 0 }).fixtures.mode, 'local');
});
