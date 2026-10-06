/**
 * Propuesta inicial de evento compartido (v0) para Fase 3.
 * Jhonatan y el responsable del productor pueden ajustar payload/versionado
 * según el ADR acordado; coordinar cambios incompatibles con sus consumidores.
 * El evento de ejemplo no sustituye la emisión desde una transición real.
 */
import type { CreditPublicReasonCode } from './credit-eligibility.contracts.js';

export const CREDIT_APPLICATION_DECIDED_EVENT_V1 =
  'credit.application.decided.v1' as const;

export interface CreditApplicationDecidedEventV1 {
  eventType: typeof CREDIT_APPLICATION_DECIDED_EVENT_V1;
  applicationId: string;
  orderId: string;
  decision: 'APPROVED' | 'REJECTED';
  policyVersion: string;
  publicReasonCodes: readonly CreditPublicReasonCode[];
  correlationId: string;
  occurredAt: string;
}
