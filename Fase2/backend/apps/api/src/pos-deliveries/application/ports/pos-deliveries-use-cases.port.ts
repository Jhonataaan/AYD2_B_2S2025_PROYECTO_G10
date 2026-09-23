import type {
  PaginatedPosDeliveriesResponse,
  PosDeliveriesQueryDto,
  PosDeliveryDto,
} from '@sgo/contracts';

export interface PosDeliveriesUseCases {
  listDeliveries(
    query: PosDeliveriesQueryDto,
  ): Promise<PaginatedPosDeliveriesResponse>;
  getDelivery(id: string): Promise<PosDeliveryDto>;
  listDeliveriesForStore(
    storeId: string,
    query: PosDeliveriesQueryDto,
  ): Promise<PaginatedPosDeliveriesResponse>;
}

export const POS_DELIVERIES_USE_CASES = Symbol('POS_DELIVERIES_USE_CASES');
