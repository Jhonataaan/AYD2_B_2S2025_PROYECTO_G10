/**
 * Clasificación de respuestas según la tabla 1.4 del contrato de carga.
 * Módulo puro: se prueba con node:test y lo usa lib/http.js dentro de k6.
 *
 *   ok                     respuesta esperada del paso
 *   valid_rejection        rechazo de negocio válido (stock insuficiente, cliente
 *                          no elegible, pago REJECTED)
 *   dependency_unavailable dependencia no disponible (crédito INDETERMINATE,
 *                          pago sin resultado: PENDING/UNKNOWN)
 *   technical_error        5xx, red, timeout, 401 con token vigente, 400
 *                          inesperado, 409 CART_VERSION_CONFLICT (delata un
 *                          carrito compartido) y cualquier otro estado inesperado
 *
 * La API devuelve problem details; el código de negocio viaja entre
 * paréntesis dentro de "detail", por ejemplo "... (INSUFFICIENT_STOCK).".
 */

export const CATEGORY = Object.freeze({
  OK: 'ok',
  VALID_REJECTION: 'valid_rejection',
  DEPENDENCY: 'dependency_unavailable',
  TECHNICAL: 'technical_error',
});

// Estados HTTP esperados por paso.
const EXPECTED = {
  session_login: [200],
  product: [200],
  cart_clear: [200, 204],
  cart_add: [200],
  credit_eligibility: [200],
  checkout_payklik: [201],
  checkout_credit: [202],
  payment: [201],
  order_status: [200],
  order_payments: [200],
};

export const STEPS = Object.freeze(Object.keys(EXPECTED));

/** Código de negocio entre paréntesis en "detail" (el último), o body.code. */
export function errorCode(body) {
  if (!body || typeof body !== 'object') return null;
  if (typeof body.code === 'string') return body.code;
  const detail = Array.isArray(body.detail) ? body.detail.join(' ') : String(body.detail ?? '');
  const matches = [...detail.matchAll(/\(([A-Z][A-Z0-9_]{2,})\)/g)];
  return matches.length ? matches[matches.length - 1][1] : null;
}

/**
 * @param {string} step  uno de STEPS
 * @param {{status:number, body:any}} res  status 0 = error de red o timeout del cliente
 * @returns {{category:string, reason:string}}
 */
export function classify(step, res) {
  if (!EXPECTED[step]) return { category: CATEGORY.TECHNICAL, reason: `paso_desconocido_${step}` };
  const status = Number(res?.status ?? 0);
  const body = res?.body ?? null;
  const code = errorCode(body);

  if (status === 0) return { category: CATEGORY.TECHNICAL, reason: 'network_or_timeout' };
  if (status >= 500) return { category: CATEGORY.TECHNICAL, reason: `http_${status}` };

  if (EXPECTED[step].includes(status)) {
    if (step === 'payment') {
      const paymentStatus = body?.status;
      if (paymentStatus === 'APPROVED') return { category: CATEGORY.OK, reason: 'ok' };
      if (paymentStatus === 'REJECTED') return { category: CATEGORY.VALID_REJECTION, reason: 'payment_rejected' };
      if (paymentStatus === 'PENDING' || paymentStatus === 'UNKNOWN') {
        return { category: CATEGORY.DEPENDENCY, reason: 'payment_without_result' };
      }
      return { category: CATEGORY.TECHNICAL, reason: 'payment_unexpected_status' };
    }
    // Un 202 de crédito debe dejar la orden en CREDIT_PENDING (ADR-025).
    if (step === 'checkout_credit' && body?.order?.status !== 'CREDIT_PENDING') {
      return { category: CATEGORY.TECHNICAL, reason: 'credit_unexpected_order_status' };
    }
    return { category: CATEGORY.OK, reason: 'ok' };
  }

  if (status === 401) return { category: CATEGORY.TECHNICAL, reason: 'unauthorized_with_token' };
  if (status === 409 && code === 'CART_VERSION_CONFLICT') return { category: CATEGORY.TECHNICAL, reason: 'cart_version_conflict' };
  if (status === 409 && code === 'INSUFFICIENT_STOCK') return { category: CATEGORY.VALID_REJECTION, reason: 'insufficient_stock' };

  if (step === 'checkout_credit' && status === 400) {
    const detail = String(body?.detail ?? '');
    if (/no es elegible/i.test(detail)) return { category: CATEGORY.VALID_REJECTION, reason: 'credit_ineligible' };
    if (/no está disponible temporalmente/i.test(detail)) return { category: CATEGORY.DEPENDENCY, reason: 'credit_indeterminate' };
  }
  return { category: CATEGORY.TECHNICAL, reason: `unexpected_${status}${code ? `_${code}` : ''}` };
}
