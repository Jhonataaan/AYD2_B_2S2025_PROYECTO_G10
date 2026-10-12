import type { CreditHistoryReaderPort } from '@sgo/contracts';
import type { CreditPolicyConfig } from '../domain/credit-policy.js';

/** Lector del historial factual del cliente (ERP más incidencias locales). */
export const CREDIT_HISTORY_READER_PORT = Symbol('CREDIT_HISTORY_READER_PORT');
export type CreditHistoryReader = CreditHistoryReaderPort;

/** Cuenta incidencias del cliente desde una fecha; fuente local de SGO-Logic. */
export const CREDIT_INCIDENT_COUNTER_PORT = Symbol(
  'CREDIT_INCIDENT_COUNTER_PORT',
);
export interface CreditIncidentCounterPort {
  countIncidentsSince(customerId: string, since: Date): Promise<number>;
}

export const CREDIT_POLICY_CONFIG = Symbol('CREDIT_POLICY_CONFIG');
export type CreditPolicyConfigValue = CreditPolicyConfig;

/** Reloj inyectable para que las pruebas no dependan de la hora real. */
export const CREDIT_CLOCK = Symbol('CREDIT_CLOCK');
export type CreditClock = () => Date;

/** Tipo del trabajo Outbox que evalúa una solicitud pendiente en el worker. */
export const CREDIT_EVALUATION_JOB_TYPE = 'credit.application.evaluation.v1';

export interface CreditEvaluationJobPayload extends Record<string, unknown> {
  applicationId: string;
  orderId: string;
}

/** Ventana de historial que se pide a las fuentes, en días. */
export const CREDIT_HISTORY_WINDOW_DAYS = 180;
