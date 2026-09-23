import { apiClient } from '../../../shared/http/api-client';
import type {
  LogiExpressScenarioState,
  LogiExpressShipmentRecord,
  LogiExpressShipmentStatus,
  LogiExpressSimulatorHealth,
  LogiExpressWebhookRecord,
  PaginatedLogiExpressShipments,
  PaginatedLogiExpressWebhooks,
  SetLogiExpressScenarioInput,
} from '../model/logiexpress-simulator.types';

const BASE = '/admin/logiexpress-simulator';

export async function fetchLogiExpressSimulatorHealth(): Promise<LogiExpressSimulatorHealth> {
  const { data } = await apiClient.get<LogiExpressSimulatorHealth>(
    `${BASE}/health`,
  );
  return data;
}

export async function fetchLogiExpressScenario(): Promise<LogiExpressScenarioState> {
  const { data } = await apiClient.get<LogiExpressScenarioState>(
    `${BASE}/scenario`,
  );
  return data;
}

export async function applyLogiExpressScenario(
  input: SetLogiExpressScenarioInput,
): Promise<LogiExpressScenarioState> {
  const { data } = await apiClient.put<LogiExpressScenarioState>(
    `${BASE}/scenario`,
    input,
  );
  return data;
}

export async function resetLogiExpressSimulator(): Promise<{ reset: true }> {
  const { data } = await apiClient.post<{ reset: true }>(
    `${BASE}/reset`,
  );
  return data;
}

export async function fetchLogiExpressShipments(
  page: number,
  limit: number,
): Promise<PaginatedLogiExpressShipments> {
  const { data } = await apiClient.get<PaginatedLogiExpressShipments>(
    `${BASE}/shipments`,
    { params: { page, limit } },
  );
  return data;
}

export async function fetchLogiExpressWebhooks(
  page: number,
  limit: number,
): Promise<PaginatedLogiExpressWebhooks> {
  const { data } = await apiClient.get<PaginatedLogiExpressWebhooks>(
    `${BASE}/webhooks`,
    { params: { page, limit } },
  );
  return data;
}

export async function emitLogiExpressDemoWebhook(input: {
  trackingId?: string;
  shipmentId?: string;
  status?: LogiExpressShipmentStatus;
  reason?: string;
}): Promise<LogiExpressWebhookRecord> {
  const { data } = await apiClient.post<LogiExpressWebhookRecord>(
    `${BASE}/webhooks/emit`,
    input,
  );
  return data;
}

export async function createLogiExpressDemoShipment(): Promise<LogiExpressShipmentRecord> {
  const { data } = await apiClient.post<LogiExpressShipmentRecord>(
    `${BASE}/shipments/demo`,
  );
  return data;
}
