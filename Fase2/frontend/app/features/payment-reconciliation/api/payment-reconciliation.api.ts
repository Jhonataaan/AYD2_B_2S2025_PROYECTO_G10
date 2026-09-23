import { apiClient } from '../../../shared/http/api-client';
import type {
  ReconciliationOverview,
  ReconciliationResult,
} from '../model/payment-reconciliation.types';

export async function fetchReconciliationOverview(): Promise<ReconciliationOverview> {
  const { data } = await apiClient.get<ReconciliationOverview>(
    '/finance/payment-reconciliation',
  );
  return data;
}

/** Consulta a la pasarela el resultado del cobro; es idempotente en el servidor. */
export async function reconcilePayment(
  paymentId: string,
): Promise<ReconciliationResult> {
  const { data } = await apiClient.post<ReconciliationResult>(
    `/finance/payment-reconciliation/${encodeURIComponent(paymentId)}/reconcile`,
  );
  return data;
}
