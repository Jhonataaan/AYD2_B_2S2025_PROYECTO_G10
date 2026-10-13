/**
 * Ruta de crédito a 30 días de una iteración, según la tabla 1.1 del contrato:
 *   DELETE /carts/current → GET /products/:slug → POST /carts/current/items →
 *   POST /checkouts (CREDIT_30_DAYS) → 202 con la orden en CREDIT_PENDING.
 *
 * La iteración termina en el 202: la decisión NO se consulta por la API
 * (GET .../credit-application devuelve null por el defecto del id del checkout).
 * La solicitud la crea el barrido de recuperación del worker unos 2-3 minutos
 * después, y la decisión y su tiempo se miden por SQL al terminar la corrida.
 *
 * Elegibilidad por iteración: no se llama a GET /checkouts/credit-eligibility
 * (lo hace setup() antes de medir); el checkout ya evalúa la elegibilidad y un
 * 400 de no elegible se clasifica como rechazo válido.
 */
import { sleep } from 'k6';
import { CATEGORY } from '../classify.js';
import { request } from '../http.js';
import { checkoutBody, skuIdFromProduct } from '../run-data.js';

/**
 * @param {{session:{token:string}, run:object, keys:object, quantity:number, thinkTimeMs:number}} ctx
 * @returns {{completed:boolean, failedStep:string|null, unauthorized:boolean}}
 */
export function creditPurchase({ session, run, keys, quantity, thinkTimeMs }) {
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

  if (call({ method: 'DELETE', path: '/carts/current', step: 'cart_clear' }).category !== CATEGORY.OK) return stop('cart_clear');
  pause();

  const product = call({ method: 'GET', path: `/products/${run.product.slug}`, step: 'product' });
  if (product.category !== CATEGORY.OK) return stop('product');
  const skuId = skuIdFromProduct(product.body, run.product.code) ?? run.product.skuId;
  pause();

  const added = call({ method: 'POST', path: '/carts/current/items', step: 'cart_add', body: { skuId, quantity } });
  if (added.category !== CATEGORY.OK) return stop('cart_add');
  pause();

  const checkout = call({
    method: 'POST',
    path: '/checkouts',
    step: 'checkout_credit',
    body: checkoutBody('CREDIT_30_DAYS', run.location),
    idempotencyKey: keys.checkout,
  });
  if (checkout.category !== CATEGORY.OK) return stop('checkout_credit');
  return { completed: true, failedStep: null, unauthorized };
}
