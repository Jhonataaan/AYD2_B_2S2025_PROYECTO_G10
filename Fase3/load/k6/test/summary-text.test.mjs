// Pruebas de lib/summary-text.js (módulo puro, sin k6).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exportableSummary, summaryText } from '../lib/summary-text.js';

const data = {
  setup_data: { sessions: [{ email: 'a@example.com', token: 'eyJhbGciOi.eyJzdWIiOi.firma' }] },
  state: { testRunDurationMs: 70000 },
  metrics: {
    iterations: { values: { count: 65 } },
    http_reqs: { values: { count: 460 } },
    step_payment_duration: { values: { count: 65, med: 37.96, 'p(95)': 88.48, 'p(99)': 117.57, max: 123.23 } },
    technical_errors: { values: { count: 0 } },
    'valid_rejections{reason:payment_rejected}': { values: { count: 2 } },
    'valid_rejections{reason:insufficient_stock}': { values: { count: 0 } },
  },
};

test('exportableSummary nunca incluye setup_data (ahí viajan los tokens)', () => {
  const exported = exportableSummary(data);
  assert.deepEqual(Object.keys(exported), ['metrics', 'state']);
  assert.doesNotMatch(JSON.stringify(exported), /eyJ|setup_data|token/);
});

test('summaryText muestra p50/p95/p99 por paso y solo motivos con conteo', () => {
  const text = summaryText(data);
  assert.match(text, /payment\s+n=\s+65\s+p50=38\.0ms\s+p95=88\.5ms\s+p99=117\.6ms\s+max=123\.2ms/);
  assert.match(text, /valid_rejections\{reason:payment_rejected\}: 2/);
  assert.doesNotMatch(text, /insufficient_stock/);
  assert.doesNotMatch(text, /eyJ/);
});
