/**
 * Cuerpos de petición que usan los fixtures (calentamiento de crédito).
 *
 * Copia deliberada de k6/lib/run-data.js: el paquete fixtures/ debe ser
 * autocontenido porque la imagen del Job de staging solo copia
 * Fase3/load/fixtures. Fase3/load/test/fixtures-self-contained.test.mjs
 * comprueba que ambas versiones coincidan y que fixtures/ no importe nada de
 * fuera de su carpeta.
 */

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

/** Token ficticio de carga; nunca representa una tarjeta real. */
export function paymentBody() {
  return { method: 'CARD', paymentToken: 'tok_load_visa' };
}
