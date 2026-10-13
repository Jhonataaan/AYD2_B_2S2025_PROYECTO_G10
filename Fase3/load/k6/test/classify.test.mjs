// Pruebas de lib/classify.js según la tabla 1.4 del contrato.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORY, classify, errorCode } from '../lib/classify.js';

const problem = (status, detail) => ({ status, body: { type: 'about:blank', title: 'x', status, detail } });

test('errorCode toma el último código entre paréntesis de detail', () => {
  assert.equal(errorCode({ detail: 'Stock insuficiente para reservar el SKU X (INSUFFICIENT_STOCK).' }), 'INSUFFICIENT_STOCK');
  assert.equal(errorCode({ detail: 'El carrito fue modificado desde otro canal (CART_VERSION_CONFLICT)' }), 'CART_VERSION_CONFLICT');
  assert.equal(errorCode({ code: 'X_CODE' }), 'X_CODE');
  assert.equal(errorCode({ detail: 'sin código (a)' }), null);
  assert.equal(errorCode(null), null);
});

test('respuestas esperadas por paso son ok', () => {
  for (const [step, status] of [['cart_clear', 200], ['cart_clear', 204], ['cart_add', 200], ['product', 200],
    ['checkout_payklik', 201], ['order_status', 200], ['order_payments', 200], ['session_login', 200], ['credit_eligibility', 200]]) {
    assert.deepEqual(classify(step, { status, body: {} }), { category: CATEGORY.OK, reason: 'ok' }, `${step} ${status}`);
  }
});

test('pago: APPROVED ok, REJECTED rechazo válido, PENDING/UNKNOWN dependencia', () => {
  assert.equal(classify('payment', { status: 201, body: { status: 'APPROVED' } }).category, CATEGORY.OK);
  assert.deepEqual(classify('payment', { status: 201, body: { status: 'REJECTED' } }), { category: CATEGORY.VALID_REJECTION, reason: 'payment_rejected' });
  for (const s of ['PENDING', 'UNKNOWN']) {
    assert.deepEqual(classify('payment', { status: 201, body: { status: s } }), { category: CATEGORY.DEPENDENCY, reason: 'payment_without_result' });
  }
  assert.equal(classify('payment', { status: 201, body: {} }).category, CATEGORY.TECHNICAL);
});

test('409 de stock es rechazo válido; 409 CART_VERSION_CONFLICT es error técnico', () => {
  assert.deepEqual(classify('checkout_payklik', problem(409, 'Stock insuficiente para reservar el SKU X (INSUFFICIENT_STOCK).')),
    { category: CATEGORY.VALID_REJECTION, reason: 'insufficient_stock' });
  assert.deepEqual(classify('cart_add', problem(409, 'El carrito fue modificado desde otro canal (CART_VERSION_CONFLICT)')),
    { category: CATEGORY.TECHNICAL, reason: 'cart_version_conflict' });
});

test('crédito: 202 es ok solo si la orden queda en CREDIT_PENDING', () => {
  assert.deepEqual(classify('checkout_credit', { status: 202, body: { order: { status: 'CREDIT_PENDING' } } }),
    { category: CATEGORY.OK, reason: 'ok' });
  for (const body of [{}, { order: { status: 'PENDING_PAYMENT' } }, null]) {
    assert.deepEqual(classify('checkout_credit', { status: 202, body }),
      { category: CATEGORY.TECHNICAL, reason: 'credit_unexpected_order_status' });
  }
  // Un 201 (respuesta de PayKlik) en la ruta de crédito es un estado no previsto.
  assert.equal(classify('checkout_credit', { status: 201, body: { order: { status: 'PENDING_PAYMENT' } } }).category, CATEGORY.TECHNICAL);
});

test('crédito: no elegible es rechazo válido; no evaluable es dependencia', () => {
  assert.deepEqual(classify('checkout_credit', problem(400, 'El cliente no es elegible para compra a crédito de 30 días (INSUFFICIENT_HISTORY).')),
    { category: CATEGORY.VALID_REJECTION, reason: 'credit_ineligible' });
  assert.deepEqual(classify('checkout_credit', problem(400, 'La evaluación de crédito no está disponible temporalmente.')),
    { category: CATEGORY.DEPENDENCY, reason: 'credit_indeterminate' });
});

test('errores técnicos: red, 5xx, 401, 400 inesperado y estados no previstos', () => {
  assert.deepEqual(classify('checkout_payklik', { status: 0, body: null }), { category: CATEGORY.TECHNICAL, reason: 'network_or_timeout' });
  assert.deepEqual(classify('payment', { status: 503, body: null }), { category: CATEGORY.TECHNICAL, reason: 'http_503' });
  assert.deepEqual(classify('cart_add', problem(401, 'Unauthorized')), { category: CATEGORY.TECHNICAL, reason: 'unauthorized_with_token' });
  assert.equal(classify('checkout_payklik', problem(400, 'Falta Idempotency-Key')).category, CATEGORY.TECHNICAL);
  assert.equal(classify('product', { status: 404, body: null }).reason, 'unexpected_404');
  assert.equal(classify('no_existe', { status: 200 }).category, CATEGORY.TECHNICAL);
});
