/**
 * Propuesta inicial de contrato compartido (v0) para Fase 3.
 * Edison y Salvatierra pueden adaptar el flujo y los estados al acordar
 * persistencia/checkout; coordinar cambios incompatibles con los consumidores.
 * La identidad y el monto confiables se resuelven en backend.
 */
import type { Money, OperationContext } from '../common/operation-context.js';
import type { CreditPublicReasonCode } from './credit-eligibility.contracts.js';

export const CREDIT_REPAYMENT_PERIOD_DAYS = 30 as const;

/** Estados iniciales propuestos para el contrato v1; revisar junto al ADR. */
export const CREDIT_APPLICATION_STATUSES = [
  'PENDING_EVALUATION',
  'APPROVED',
  'REJECTED',
] as const;

export type CreditApplicationStatus =
  (typeof CREDIT_APPLICATION_STATUSES)[number];

/** Entrada pública mínima; identidad e importe se resuelven en el backend. */
export interface CreateCreditApplicationRequestV1 {
  orderId: string;
}

/** Comando interno construido tras autenticar al dueño del pedido. */
export interface CreateCreditApplicationCommandV1 {
  orderId: string;
  customerId: string;
  amount: Money;
  context: OperationContext & { idempotencyKey: string };
}

export interface CreditApplicationResultV1 {
  applicationId: string;
  orderId: string;
  status: CreditApplicationStatus;
  requestedAmount: Money;
  repaymentPeriodDays: typeof CREDIT_REPAYMENT_PERIOD_DAYS;
  policyVersion?: string;
  publicReasonCodes: readonly CreditPublicReasonCode[];
  createdAt: string;
  decidedAt?: string;
  dueAt?: string;
}

export interface GetCreditApplicationQueryV1 {
  applicationId: string;
}

export const CREDIT_APPLICATION_PORT = Symbol('CREDIT_APPLICATION_PORT');

export interface CreditApplicationPort {
  createApplication(
    command: CreateCreditApplicationCommandV1,
  ): Promise<CreditApplicationResultV1>;

  getApplicationByOrderId(
    orderId: string,
    customerId: string,
  ): Promise<CreditApplicationResultV1 | null>;

  getApplicationById(
    applicationId: string,
    customerId: string,
  ): Promise<CreditApplicationResultV1 | null>;
}
