import { apiClient } from '../../../shared/http/api-client';
import type {
  CreateInventoryMovementInput,
  InventoryMovement,
  InventoryQueryFilters,
  PaginatedInventoryBalances,
  PaginatedInventoryMovements,
  SkuAvailability,
} from '../model/inventory.types';

export async function fetchInventoryBalances(
  filters: InventoryQueryFilters = {},
): Promise<PaginatedInventoryBalances> {
  const { data } = await apiClient.get<PaginatedInventoryBalances>(
    '/inventory',
    { params: filters },
  );
  return data;
}

export async function fetchSkuAvailability(
  sku: string,
): Promise<SkuAvailability> {
  const { data } = await apiClient.get<SkuAvailability>(
    `/inventory/${encodeURIComponent(sku)}`,
  );
  return data;
}

export async function fetchSkuMovements(
  sku: string,
  page: number,
  limit: number,
): Promise<PaginatedInventoryMovements> {
  const { data } = await apiClient.get<PaginatedInventoryMovements>(
    `/inventory/${encodeURIComponent(sku)}/movements`,
    { params: { page, limit } },
  );
  return data;
}

export async function createInventoryMovement(
  input: CreateInventoryMovementInput,
  idempotencyKey: string,
): Promise<InventoryMovement> {
  const { data } = await apiClient.post<InventoryMovement>(
    '/inventory/movements',
    input,
    { headers: { 'Idempotency-Key': idempotencyKey } },
  );
  return data;
}
