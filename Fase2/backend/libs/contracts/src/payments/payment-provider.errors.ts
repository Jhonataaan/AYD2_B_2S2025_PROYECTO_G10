/**
 * Códigos sanitizados de fallo de la pasarela.
 *
 * - `PROVIDER_TIMEOUT`: el resultado es **desconocido**; el cobro pudo procesarse.
 *   Hay que consultar por llave de idempotencia antes de reintentar.
 * - `PROVIDER_UNAVAILABLE`: red, 429 o 5xx; reintentable con la misma llave.
 * - El resto no debe reintentarse a ciegas.
 */
export const PAYMENT_PROVIDER_ERROR_CODES = [
  'PROVIDER_TIMEOUT',
  'PROVIDER_UNAVAILABLE',
  'PROVIDER_UNAUTHORIZED',
  'PROVIDER_NOT_FOUND',
  'PROVIDER_IDEMPOTENCY_CONFLICT',
  'PROVIDER_REJECTED_REQUEST',
  'PROVIDER_INVALID_RESPONSE',
] as const;

export type PaymentProviderErrorCode =
  (typeof PAYMENT_PROVIDER_ERROR_CODES)[number];

const RETRYABLE_CODES: readonly PaymentProviderErrorCode[] = [
  'PROVIDER_TIMEOUT',
  'PROVIDER_UNAVAILABLE',
];

export class PaymentProviderError extends Error {
  readonly retryable: boolean;

  constructor(
    readonly code: PaymentProviderErrorCode,
    /** Código de negocio del proveedor, ya validado y sin datos sensibles. */
    readonly providerCode?: string,
  ) {
    super(providerCode ? `${code}: ${providerCode}` : code);
    this.name = 'PaymentProviderError';
    this.retryable = RETRYABLE_CODES.includes(code);
  }
}
