import {
  CREDIT_POLICY_V1_DEFAULTS,
  type CreditPolicyConfig,
} from './domain/credit-policy.js';

const HOUR_MS = 60 * 60 * 1000;
const SECOND_MS = 1000;

type ConfigGetter = (key: string) => string | number | undefined;

function numberOr(value: string | number | undefined, fallback: number): number {
  if (value === undefined || value === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * Construye la política desde variables de entorno. Cualquier parámetro
 * ausente conserva el valor por defecto; la versión debe cambiarse junto con
 * los límites para que cada decisión persistida indique qué reglas la tomaron.
 */
export function creditPolicyConfigFromEnv(get: ConfigGetter): CreditPolicyConfig {
  const defaults = CREDIT_POLICY_V1_DEFAULTS;
  return {
    version:
      (get('CREDIT_POLICY_VERSION') as string | undefined) || defaults.version,
    currency: defaults.currency,
    maxAmountMinor: numberOr(
      get('CREDIT_MAX_AMOUNT_MINOR'),
      defaults.maxAmountMinor,
    ),
    minOrderCount: numberOr(get('CREDIT_MIN_ORDER_COUNT'), defaults.minOrderCount),
    maxUnpaidCount: numberOr(
      get('CREDIT_MAX_UNPAID_COUNT'),
      defaults.maxUnpaidCount,
    ),
    maxLatePaymentRatio: numberOr(
      get('CREDIT_MAX_LATE_PAYMENT_RATIO'),
      defaults.maxLatePaymentRatio,
    ),
    maxReturnedAmountRatio: numberOr(
      get('CREDIT_MAX_RETURNED_AMOUNT_RATIO'),
      defaults.maxReturnedAmountRatio,
    ),
    maxIncidentCount: numberOr(
      get('CREDIT_MAX_INCIDENT_COUNT'),
      defaults.maxIncidentCount,
    ),
    maxHistoryAgeMs:
      numberOr(
        get('CREDIT_MAX_HISTORY_AGE_HOURS'),
        defaults.maxHistoryAgeMs / HOUR_MS,
      ) * HOUR_MS,
    eligibilityValidityMs:
      numberOr(
        get('CREDIT_ELIGIBILITY_VALIDITY_SECONDS'),
        defaults.eligibilityValidityMs / SECOND_MS,
      ) * SECOND_MS,
  };
}
