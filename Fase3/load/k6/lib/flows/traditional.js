/**
 * Ruta tradicional (PayKlik) de una iteración, según la tabla 1.1 del contrato:
 *   DELETE /carts/current → GET /products/:slug → POST /carts/current/items →
 *   POST /checkouts (PAYKLIK) → POST /orders/:id/payments →
 *   GET /orders/:id/status → GET /orders/:id/payments
 *
 * Si un paso no responde lo esperado, la iteración se corta: los pasos
 * siguientes dependen de él. La clasificación y las métricas las hace http.js.
 */
import { sleep } from 'k6';
import { CATEGORY } from '../classify.js';
import { request } from '../http.js';
import { checkoutBody, paymentBody, skuIdFromProduct } from '../run-data.js';

/**
 * @param {{session:{token:string}, run:object, keys:object, quantity:number, thinkTimeMs:number}} ctx
 * @returns {{completed:boolean, failedStep:string|null, unauthorized:boolean}}
 */
export function traditionalPurchase({ session, run, keys, quantity, thinkTimeMs }) {
  const token = session.token;
  const correlationId = keys.correlationId;
  let unauthorized = false;

  const call = (options) => {
    const res = request({ token, correlationId, ...options });
    if (res.status === 401) unauthorized = true;
    return res;
  };
  const stop = (failedStep) => ({ completed: false, failedStep, unauthorized });
  const pause = () => {
    if (thinkTimeMs > 0) sleep(thinkTimeMs / 1000);
  };

  // La limpieza del carrito tras el checkout es best-effort: se vacía al empezar.
  if (call({ method: 'DELETE', path: '/carts/current', step: 'cart_clear' }).category !== CATEGORY.OK) return stop('cart_clear');
  pause();

  const product = call({ method: 'GET', path: `/products/${run.product.slug}`, step: 'product' });
  if (product.category !== CATEGORY.OK) return stop('product');
  // El SKU se toma del detalle publicado; el id del manifest solo es respaldo.
  const skuId = skuIdFromProduct(product.body, run.product.code) ?? run.product.skuId;
  pause();

  const added = call({ method: 'POST', path: '/carts/current/items', step: 'cart_add', body: { skuId, quantity } });
  if (added.category !== CATEGORY.OK) return stop('cart_add');
  pause();

  const checkout = call({
    method: 'POST',
    path: '/checkouts',
    step: 'checkout_payklik',
    body: checkoutBody('PAYKLIK', run.location),
    idempotencyKey: keys.checkout,
  });
  const orderId = checkout.body?.order?.id;
  if (checkout.category !== CATEGORY.OK || !orderId) return stop('checkout_payklik');
  pause();

  const payment = call({
    method: 'POST',
    path: `/orders/${orderId}/payments`,
    step: 'payment',
    body: paymentBody(),
    idempotencyKey: keys.payment,
  });
  if (payment.category !== CATEGORY.OK) return stop('payment');
  pause();

  if (call({ method: 'GET', path: `/orders/${orderId}/status`, step: 'order_status' }).category !== CATEGORY.OK) {
    return stop('order_status');
  }
  if (call({ method: 'GET', path: `/orders/${orderId}/payments`, step: 'order_payments' }).category !== CATEGORY.OK) {
    return stop('order_payments');
  }
  return { completed: true, failedStep: null, unauthorized };
}
