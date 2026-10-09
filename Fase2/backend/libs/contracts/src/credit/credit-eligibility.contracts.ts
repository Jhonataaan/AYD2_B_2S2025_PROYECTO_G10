/**
 * Propuesta inicial de contrato compartido (v0) para Fase 3.
 * Edison puede adaptar estados y razones al diseñar la política aprobada;
 * coordinar cambios incompatibles con quienes consumen este contrato.
 * Este archivo no contiene score, umbrales ni reglas de negocio.
 */
import type { OperationContext, Money } from '../common/operation-context.js';

export const CREDIT_ELIGIBILITY_STATUSES = [
  'ELIGIBLE',
  'INELIGIBLE',
  'INDETERMINATE',
] as const;

export type CreditEligibilityStatus =
  (typeof CREDIT_ELIGIBILITY_STATUSES)[number];

/** Códigos públicos estables; el cliente los traduce a mensajes localizados. */
export const CREDIT_PUBLIC_REASON_CODES = [
  'POLICY_CRITERIA_NOT_MET',
  'INSUFFICIENT_HISTORY',
  'HISTORY_UNAVAILABLE',
  'HISTORY_OUTDATED',
  'AMOUNT_NOT_SUPPORTED',
] as const;

export type CreditPublicReasonCode =
  (typeof CREDIT_PUBLIC_REASON_CODES)[number];

/** Datos confiables del pedido; el monto se obtiene del snapshot en el backend. */
export interface CreditEligibilityQueryV1 {
  customerId: string;
  orderId: string;
  amount: Money;
}

export interface CreditEligibilityResultV1 {
  status: CreditEligibilityStatus;
  policyVersion: string;
  evaluatedAt: string;
  validUntil?: string;
  publicReasonCodes: readonly CreditPublicReasonCode[];
}

export const CREDIT_ELIGIBILITY_PORT = Symbol('CREDIT_ELIGIBILITY_PORT');

export interface CreditEligibilityPort {
  evaluateEligibility(
    query: CreditEligibilityQueryV1,
    context: OperationContext,
  ): Promise<CreditEligibilityResultV1>;
}
