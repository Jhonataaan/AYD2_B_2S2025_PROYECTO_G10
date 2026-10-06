/**
 * Propuesta inicial de contrato compartido (v0) para Fase 3.
 * Jaqueline puede adaptar campos y fuentes según lo que confirme en el código;
 * coordinar cambios incompatibles con quienes consumen este contrato.
 * No define reglas de elegibilidad ni afirma que todas las fuentes existan.
 */
import type { OperationContext } from '../common/operation-context.js';
import type { Money } from '../common/operation-context.js';

export type CreditHistoryPeriod = Readonly<{
  from: string;
  to: string;
}>;

export type CreditHistorySection<T> =
  | Readonly<{
      status: 'AVAILABLE';
      source: string;
      observedAt: string;
      period: CreditHistoryPeriod;
      data: T;
    }>
  | Readonly<{
      status: 'NO_HISTORY';
      source: string;
      observedAt?: string;
    }>
  | Readonly<{
      status: 'UNAVAILABLE';
      source: string;
      observedAt: string;
      reasonCode:
        'SOURCE_UNAVAILABLE' | 'SOURCE_TIMEOUT' | 'INVALID_SOURCE_DATA';
    }>;

export interface PurchaseHistoryFacts {
  orderCount: number;
  totalAmount: Money;
}

export interface PaymentHistoryFacts {
  dueCount: number;
  paidOnTimeCount: number;
  paidLateCount: number;
  unpaidCount: number;
}

export interface ReturnHistoryFacts {
  returnCount: number;
  returnedAmount: Money;
}

export interface IncidentHistoryFacts {
  incidentCount: number;
}

/**
 * Snapshot factual; no contiene score ni aplica reglas de elegibilidad.
 * Las fechas son ISO 8601 UTC y los conteos/importes son datos de origen.
 */
export interface CreditHistorySnapshotV1 {
  customerId: string;
  generatedAt: string;
  purchases: CreditHistorySection<PurchaseHistoryFacts>;
  payments: CreditHistorySection<PaymentHistoryFacts>;
  returns: CreditHistorySection<ReturnHistoryFacts>;
  incidents: CreditHistorySection<IncidentHistoryFacts>;
}

export interface CreditHistoryQueryV1 {
  customerId: string;
  asOf?: string;
}

export interface CreditHistoryReaderPort {
  getCustomerCreditHistory(
    query: CreditHistoryQueryV1,
    context: OperationContext,
  ): Promise<CreditHistorySnapshotV1>;
}
