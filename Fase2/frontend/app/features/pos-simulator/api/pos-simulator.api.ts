import { apiClient } from '../../../shared/http/api-client';
import type {
  PaginatedPosEvents,
  PosScenarioState,
  PosSimulatorHealth,
  SetPosScenarioInput,
} from '../model/pos-simulator.types';

const BASE = '/admin/pos-simulator';

export async function fetchPosSimulatorHealth(): Promise<PosSimulatorHealth> {
  const { data } = await apiClient.get<PosSimulatorHealth>(`${BASE}/health`);
  return data;
}

export async function fetchPosStoreScenario(
  storeId: string,
): Promise<PosScenarioState> {
  const { data } = await apiClient.get<PosScenarioState>(
    `${BASE}/stores/${encodeURIComponent(storeId)}/scenario`,
  );
  return data;
}

export async function applyPosStoreScenario(
  storeId: string,
  input: SetPosScenarioInput,
): Promise<PosScenarioState> {
  const { data } = await apiClient.put<PosScenarioState>(
    `${BASE}/stores/${encodeURIComponent(storeId)}/scenario`,
    input,
  );
  return data;
}

export async function resetPosStore(
  storeId: string,
): Promise<{ storeId?: string; reset: true }> {
  const { data } = await apiClient.post<{ storeId?: string; reset: true }>(
    `${BASE}/stores/${encodeURIComponent(storeId)}/reset`,
  );
  return data;
}

export async function fetchPosStoreEvents(
  storeId: string,
  page: number,
  limit: number,
): Promise<PaginatedPosEvents> {
  const { data } = await apiClient.get<PaginatedPosEvents>(
    `${BASE}/stores/${encodeURIComponent(storeId)}/events`,
    { params: { page, limit } },
  );
  return data;
}
