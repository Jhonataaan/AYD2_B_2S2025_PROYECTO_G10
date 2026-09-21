import { apiClient } from '../../../shared/http/api-client';
import type {
  PaginatedPayklikPayments,
  PayklikPaymentRecord,
  PayklikScenarioState,
  PayklikSimulatorHealth,
  SetPayklikScenarioInput,
} from '../model/payklik-simulator.types';

const BASE = '/admin/payklik-simulator';

export async function fetchPayklikSimulatorHealth(): Promise<PayklikSimulatorHealth> {
  const { data } = await apiClient.get<PayklikSimulatorHealth>(`${BASE}/health`);
  return data;
}

export async function fetchPayklikScenario(): Promise<PayklikScenarioState> {
  const { data } = await apiClient.get<PayklikScenarioState>(`${BASE}/scenario`);
  return data;
}

export async function applyPayklikScenario(
  input: SetPayklikScenarioInput,
): Promise<PayklikScenarioState> {
  const { data } = await apiClient.put<PayklikScenarioState>(
    `${BASE}/scenario`,
    input,
  );
  return data;
}

export async function resetPayklikSimulator(): Promise<{ reset: true }> {
  const { data } = await apiClient.post<{ reset: true }>(`${BASE}/reset`);
  return data;
}

export async function fetchPayklikPayments(
  page: number,
  limit: number,
): Promise<PaginatedPayklikPayments> {
  const { data } = await apiClient.get<PaginatedPayklikPayments>(
    `${BASE}/payments`,
    { params: { page, limit } },
  );
  return data;
}

export async function fetchPayklikPayment(
  paymentId: string,
): Promise<PayklikPaymentRecord> {
  const { data } = await apiClient.get<PayklikPaymentRecord>(
    `${BASE}/payments/${encodeURIComponent(paymentId)}`,
  );
  return data;
}
