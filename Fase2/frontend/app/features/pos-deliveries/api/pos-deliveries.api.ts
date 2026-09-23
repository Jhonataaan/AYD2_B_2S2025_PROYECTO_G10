import { apiClient } from '../../../shared/http/api-client';
import type {
  PaginatedPosDeliveries,
  PosDeliveriesQueryFilters,
} from '../model/pos-delivery.types';

export async function fetchPosDeliveries(
  filters: PosDeliveriesQueryFilters = {},
): Promise<PaginatedPosDeliveries> {
  const { data } = await apiClient.get<PaginatedPosDeliveries>(
    '/pos-deliveries',
    { params: filters },
  );
  return data;
}

export async function fetchPosDeliveriesForStore(
  storeId: string,
  filters: PosDeliveriesQueryFilters = {},
): Promise<PaginatedPosDeliveries> {
  const { data } = await apiClient.get<PaginatedPosDeliveries>(
    `/pos-deliveries/stores/${encodeURIComponent(storeId)}`,
    { params: filters },
  );
  return data;
}
