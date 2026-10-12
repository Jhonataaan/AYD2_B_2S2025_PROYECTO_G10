import type { Money, OperationContext } from '../common/operation-context.js';

export const ERP_CREDIT_HISTORY_PORT = Symbol.for('ERP_CREDIT_HISTORY_PORT');

export interface ErpPurchasesData {
  orderCount: number;
  totalAmount: Money;
}

export interface ErpPaymentsData {
  dueCount: number;
  paidOnTimeCount: number;
  paidLateCount: number;
  unpaidCount: number;
}

export interface ErpReturnsData {
  returnCount: number;
  returnedAmount: Money;
}

/**
 * Payload JSON que devuelve el simulador ERP en GET /customers/:customerId/credit-history
 */
export interface ErpCustomerCreditHistoryResponse {
  customerId: string;
  hasHistory: boolean;
  observedAt: string;
  period: {
    from: string;
    to: string;
  };
  purchases?: ErpPurchasesData;
  payments?: ErpPaymentsData;
  returns?: ErpReturnsData;
}

export interface ErpCreditHistoryPort {
  /**
   * Consulta el historial de comportamiento del cliente en el ERP heredado.
   * Si el cliente no tiene historial o no existe en el ERP, devuelve un registro con `hasHistory: false`
   */
  fetchCreditHistory(
    customerId: string,
    context: OperationContext,
  ): Promise<ErpCustomerCreditHistoryResponse | null>;
}