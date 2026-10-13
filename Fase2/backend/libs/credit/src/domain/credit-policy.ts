import type {
  CreditEligibilityStatus,
  CreditPublicReasonCode,
  Money,
} from '@sgo/contracts';
import type { CreditSignals } from './credit-signals.js';

/**
 * Parámetros de la política de crédito. Todos son configurables: la política
 * no tiene valores quemados en las reglas, solo en `CREDIT_POLICY_V1_DEFAULTS`.
 * Cambiar un parámetro de negocio exige subir `version` para que cada decisión
 * persistida indique con qué reglas se tomó.
 */
export interface CreditPolicyConfig {
  version: string;
  /** Moneda única soportada; cualquier otra no es evaluable. */
  currency: string;
  /** Monto máximo a financiar, en unidades menores. */
  maxAmountMinor: number;
  /** Compras mínimas en la ventana para considerar que hay historia. */
  minOrderCount: number;
  /** Pagos vencidos sin pagar tolerados. */
  maxUnpaidCount: number;
  /** Proporción máxima de pagos tardíos sobre los vencidos (0 a 1). */
  maxLatePaymentRatio: number;
  /** Proporción máxima del monto devuelto sobre el comprado (0 a 1). */
  maxReturnedAmountRatio: number;
  /** Incidencias toleradas. */
  maxIncidentCount: number;
  /** Antigüedad máxima de la observación del historial. */
  maxHistoryAgeMs: number;
  /** Tiempo durante el cual una elegibilidad calculada sigue vigente. */
  eligibilityValidityMs: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Valores iniciales de la política v1. Son una propuesta técnica que se
 * ajusta por configuración; no representan una regla de negocio aprobada.
 */
export const CREDIT_POLICY_V1_DEFAULTS: Readonly<CreditPolicyConfig> = {
  version: 'v1.1.0',
  currency: 'GTQ',
  maxAmountMinor: 5_000_000,
  minOrderCount: 2,
  maxUnpaidCount: 0,
  maxLatePaymentRatio: 0.25,
  maxReturnedAmountRatio: 0.3,
  maxIncidentCount: 2,
  maxHistoryAgeMs: 30 * DAY_MS,
  eligibilityValidityMs: 15 * 60 * 1000,
};

/** Reglas evaluadas, para auditar una decisión sin guardar el historial crudo. */
export const CREDIT_POLICY_RULES = [
  'AMOUNT_WITHIN_LIMIT',
  'HISTORY_AVAILABLE',
  'HISTORY_FRESH',
  'HAS_PURCHASE_HISTORY',
  'HAS_PAYMENT_HISTORY',
  'NO_UNPAID_PAYMENTS',
  'LATE_PAYMENTS_WITHIN_LIMIT',
  'RETURNS_WITHIN_LIMIT',
  'INCIDENTS_WITHIN_LIMIT',
] as const;

export type CreditPolicyRule = (typeof CREDIT_POLICY_RULES)[number];

export interface CreditRuleCheck {
  rule: CreditPolicyRule;
  passed: boolean;
}

export interface CreditPolicyDecision {
  status: CreditEligibilityStatus;
  policyVersion: string;
  evaluatedAt: string;
  /** Solo para elegibles: hasta cuándo se puede confiar en el resultado. */
  validUntil?: string;
  publicReasonCodes: readonly CreditPublicReasonCode[];
  /** Resultado de cada regla evaluada; es de uso interno, no se expone al cliente. */
  checks: readonly CreditRuleCheck[];
}

export interface CreditPolicyInput {
  amount: Money;
  signals: CreditSignals;
  now: Date;
}

/**
 * Verifica solo el monto. Es independiente del historial, así que permite
 * rechazar un importe no soportado sin consultar al ERP.
 */
export function assessAmount(
  amount: Money,
  config: CreditPolicyConfig,
): CreditRuleCheck {
  const supported =
    Number.isSafeInteger(amount.amountMinor) &&
    amount.amountMinor > 0 &&
    amount.currency === config.currency &&
    amount.amountMinor <= config.maxAmountMinor;
  return { rule: 'AMOUNT_WITHIN_LIMIT', passed: supported };
}

/**
 * Evalúa la elegibilidad de forma determinista: la misma entrada, reloj y
 * configuración producen siempre la misma decisión. Una falla técnica o un
 * dato desactualizado produce `INDETERMINATE`, nunca un rechazo financiero.
 */
export function evaluateCreditPolicy(
  input: CreditPolicyInput,
  config: CreditPolicyConfig,
): CreditPolicyDecision {
  const evaluatedAt = input.now.toISOString();
  const base = { policyVersion: config.version, evaluatedAt };
  const checks: CreditRuleCheck[] = [];

  const amountCheck = assessAmount(input.amount, config);
  checks.push(amountCheck);
  if (!amountCheck.passed) {
    return {
      ...base,
      status: 'INELIGIBLE',
      publicReasonCodes: ['AMOUNT_NOT_SUPPORTED'],
      checks,
    };
  }

  const { purchases, payments, returns, incidents } = input.signals;
  const sections = [purchases, payments, returns, incidents];

  // Una fuente caída o con datos incoherentes no dice nada del cliente.
  const historyAvailable = sections.every((s) => s.kind !== 'UNAVAILABLE');
  checks.push({ rule: 'HISTORY_AVAILABLE', passed: historyAvailable });
  if (!historyAvailable) {
    return {
      ...base,
      status: 'INDETERMINATE',
      publicReasonCodes: ['HISTORY_UNAVAILABLE'],
      checks,
    };
  }

  const oldestObservation = Math.min(
    ...sections.flatMap((s) =>
      s.kind === 'DATA' ? [Date.parse(s.observedAt)] : [],
    ),
  );
  const historyFresh =
    !Number.isFinite(oldestObservation) ||
    input.now.getTime() - oldestObservation <= config.maxHistoryAgeMs;
  checks.push({ rule: 'HISTORY_FRESH', passed: historyFresh });
  if (!historyFresh) {
    return {
      ...base,
      status: 'INDETERMINATE',
      publicReasonCodes: ['HISTORY_OUTDATED'],
      checks,
    };
  }

  // Sin compras suficientes no hay base para financiar; no es mal historial.
  const hasPurchaseHistory =
    purchases.kind === 'DATA' &&
    purchases.data.orderCount >= config.minOrderCount;
  checks.push({ rule: 'HAS_PURCHASE_HISTORY', passed: hasPurchaseHistory });
  if (!hasPurchaseHistory || purchases.kind !== 'DATA') {
    return {
      ...base,
      status: 'INELIGIBLE',
      publicReasonCodes: ['INSUFFICIENT_HISTORY'],
      checks,
    };
  }

  // Un checkout sin pagar no demuestra comportamiento de pago. Exigir al menos
  // tantos pagos realizados como compras mínimas evita fabricar elegibilidad.
  const hasPaymentHistory =
    payments.kind === 'DATA' &&
    payments.data.paidOnTimeCount + payments.data.paidLateCount >=
      config.minOrderCount;
  checks.push({ rule: 'HAS_PAYMENT_HISTORY', passed: hasPaymentHistory });
  if (!hasPaymentHistory) {
    return {
      ...base,
      status: 'INELIGIBLE',
      publicReasonCodes: ['INSUFFICIENT_HISTORY'],
      checks,
    };
  }

  // Sin registros de devoluciones o incidencias no hay señal negativa.
  const noUnpaid =
    payments.kind !== 'DATA' ||
    payments.data.unpaidCount <= config.maxUnpaidCount;
  const lateWithinLimit =
    payments.kind !== 'DATA' ||
    payments.data.dueCount === 0 ||
    payments.data.paidLateCount / payments.data.dueCount <=
      config.maxLatePaymentRatio;
  const returnsWithinLimit =
    returns.kind !== 'DATA' ||
    purchases.data.totalAmount.amountMinor === 0 ||
    returns.data.returnedAmount.amountMinor /
      purchases.data.totalAmount.amountMinor <=
      config.maxReturnedAmountRatio;
  const incidentsWithinLimit =
    incidents.kind !== 'DATA' ||
    incidents.data.incidentCount <= config.maxIncidentCount;

  checks.push(
    { rule: 'NO_UNPAID_PAYMENTS', passed: noUnpaid },
    { rule: 'LATE_PAYMENTS_WITHIN_LIMIT', passed: lateWithinLimit },
    { rule: 'RETURNS_WITHIN_LIMIT', passed: returnsWithinLimit },
    { rule: 'INCIDENTS_WITHIN_LIMIT', passed: incidentsWithinLimit },
  );

  const behaviorOk =
    noUnpaid && lateWithinLimit && returnsWithinLimit && incidentsWithinLimit;
  if (!behaviorOk) {
    return {
      ...base,
      status: 'INELIGIBLE',
      publicReasonCodes: ['POLICY_CRITERIA_NOT_MET'],
      checks,
    };
  }

  return {
    ...base,
    status: 'ELIGIBLE',
    validUntil: new Date(
      input.now.getTime() + config.eligibilityValidityMs,
    ).toISOString(),
    publicReasonCodes: [],
    checks,
  };
}
