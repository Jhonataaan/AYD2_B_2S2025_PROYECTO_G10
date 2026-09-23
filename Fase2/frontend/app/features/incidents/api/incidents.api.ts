import { apiClient } from '@/app/shared/http/api-client';
import type {
  ApproveIncidentInput,
  CreateIncidentInput,
  IncidentDto,
  IncidentQueryFilters,
  PaginatedIncidentsResultDto,
  ProcessIncidentInput,
  RejectIncidentInput,
} from '../model/incident.types';

export async function fetchOrderIncidents(orderId: string): Promise<IncidentDto[]> {
  const { data } = await apiClient.get<IncidentDto[]>(
    `/orders/${encodeURIComponent(orderId)}/incidents`,
  );
  return data;
}

export async function fetchIncidentById(id: string): Promise<IncidentDto> {
  const { data } = await apiClient.get<IncidentDto>(
    `/incidents/${encodeURIComponent(id)}`,
  );
  return data;
}

export async function createOrderIncident(
  orderId: string,
  input: CreateIncidentInput,
  idempotencyKey?: string,
): Promise<IncidentDto> {
  const headers: Record<string, string> = {};
  if (idempotencyKey) {
    headers['Idempotency-Key'] = idempotencyKey;
  }
  const { data } = await apiClient.post<IncidentDto>(
    `/orders/${encodeURIComponent(orderId)}/incidents`,
    input,
    { headers },
  );
  return data;
}

export async function fetchIncidentsList(
  filters: IncidentQueryFilters = {},
): Promise<PaginatedIncidentsResultDto> {
  const { data } = await apiClient.get<PaginatedIncidentsResultDto>(
    '/incidents',
    { params: filters },
  );
  return data;
}

export async function approveIncident(
  id: string,
  input: ApproveIncidentInput,
): Promise<IncidentDto> {
  const { data } = await apiClient.post<IncidentDto>(
    `/incidents/${encodeURIComponent(id)}/approve`,
    input,
  );
  return data;
}

export async function rejectIncident(
  id: string,
  input: RejectIncidentInput,
): Promise<IncidentDto> {
  const { data } = await apiClient.post<IncidentDto>(
    `/incidents/${encodeURIComponent(id)}/reject`,
    input,
  );
  return data;
}

export async function processIncident(
  id: string,
  input: ProcessIncidentInput,
  idempotencyKey?: string,
): Promise<IncidentDto> {
  const headers: Record<string, string> = {};
  if (idempotencyKey) {
    headers['Idempotency-Key'] = idempotencyKey;
  }
  const { data } = await apiClient.post<IncidentDto>(
    `/incidents/${encodeURIComponent(id)}/process`,
    input,
    { headers },
  );
  return data;
}
