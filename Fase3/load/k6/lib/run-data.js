/**
 * Datos de una corrida para k6, derivados del manifest de prepare.mjs, y
 * cuerpos de las peticiones del flujo de compra.
 *
 * Módulo puro (sin APIs de k6 ni de Node): lo usa main.js dentro de k6 y se
 * prueba con node:test. Nunca contiene contraseñas ni tokens.
 */

// Alias ficticio de tarjeta: cumple PAYMENT_TOKEN_PATTERN y no tiene forma de PAN.
export const LOAD_PAYMENT_TOKEN = 'tok_load_visa';

export class RunDataError extends Error {
  constructor(message) {
    super(message);
    this.name = 'RunDataError';
  }
}

/**
 * Extrae del manifest lo que necesita k6: clientes, SKU de throughput y
 * ubicación. Falla si la corrida no está lista o no alcanza para el perfil.
 * @param {object} manifest  manifest de prepare.mjs
 * @param {{users:number, quantity:number}} profile  valores ya validados del perfil
 */
export function runDataFromManifest(manifest, { users, quantity }) {
  if (!manifest || typeof manifest !== 'object') throw new RunDataError('El manifest no es un objeto JSON.');
  if (manifest.status !== 'ready') {
    throw new RunDataError(`La corrida ${manifest.runId ?? '?'} no está lista (status "${manifest.status}"): ejecuta prepare.mjs antes de k6.`);
  }
  const emails = (manifest.created?.users ?? []).map((user) => user.email).filter(Boolean);
  if (emails.length < users) {
    throw new RunDataError(`El manifest tiene ${emails.length} clientes y el perfil necesita ${users}: cada VU usa su propio cliente.`);
  }
  const throughput = (manifest.created?.skus ?? []).find((sku) => sku.role === 'throughput');
  if (!throughput?.slug || !throughput?.code || !throughput?.skuId) {
    throw new RunDataError('El manifest no tiene el SKU de throughput completo (slug, code, skuId).');
  }
  const location = manifest.parameters?.location;
  if (!location) throw new RunDataError('El manifest no indica la ubicación del stock (parameters.location).');
  const preparedQuantity = Number(manifest.parameters?.quantityPerIteration ?? 1);
  if (preparedQuantity !== quantity) {
    throw new RunDataError(`El perfil compra ${quantity} unidad(es) por iteración y el stock se preparó para ${preparedQuantity}.`);
  }
  return {
    runId: manifest.runId,
    // Clientes calentados por prepare (--credit-users): los primeros N.
    creditUsers: Number(manifest.created?.warmup?.creditUsers ?? 0),
    emails: emails.slice(0, users),
    product: { slug: throughput.slug, code: throughput.code, skuId: throughput.skuId },
    location,
  };
}

/** Cliente asignado a un VU (1..n): un cliente y un carrito por VU. */
export function emailForVu(emails, vu) {
  if (!Number.isInteger(vu) || vu < 1 || vu > emails.length) {
    throw new RunDataError(`No hay cliente preparado para el VU ${vu} (clientes: ${emails.length}).`);
  }
  return emails[vu - 1];
}

/**
 * Veredicto de la verificación de elegibilidad de setup(): se mide solo si
 * todos los clientes son ELIGIBLE. results: [{ status, reasons }].
 */
export function eligibilityVerdict(results) {
  const byStatus = {};
  for (const result of results) {
    const key = result.status === 'ELIGIBLE' ? 'ELIGIBLE' : `${result.status}:${(result.reasons ?? []).join('+') || 'sin_motivo'}`;
    byStatus[key] = (byStatus[key] ?? 0) + 1;
  }
  const eligible = byStatus.ELIGIBLE ?? 0;
  return { ok: results.length > 0 && eligible === results.length, eligible, total: results.length, byStatus };
}

/** Id del SKU según el detalle del producto; null si no aparece activo. */
export function skuIdFromProduct(product, code) {
  const sku = (product?.skus ?? []).find((item) => item.code === code && item.active !== false);
  return sku?.id ?? null;
}

/** Checkout con recogida en la tienda donde está el stock del run. */
export function checkoutBody(paymentMode, location) {
  return {
    paymentMode,
    channel: 'WEB',
    delivery: {
      method: 'STORE_PICKUP',
      storeLocationId: location,
      recipientName: 'Cliente de carga',
    },
  };
}

export function paymentBody() {
  return { method: 'CARD', paymentToken: LOAD_PAYMENT_TOKEN };
}
