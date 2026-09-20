import type {
  CreateInventoryMovementDto,
  InventoryMovementDto,
  InventoryMovementsQueryDto,
  InventoryQueryDto,
  OperationContext,
  PaginatedInventoryBalancesResponse,
  PaginatedInventoryMovementsResponse,
  SkuAvailabilityDto,
} from '@sgo/contracts';

export interface InventoryUseCases {
  listBalances(
    query: InventoryQueryDto,
  ): Promise<PaginatedInventoryBalancesResponse>;
  getSkuAvailability(skuIdentifier: string): Promise<SkuAvailabilityDto>;
  createMovement(
    dto: CreateInventoryMovementDto,
    actorId: string,
    context: OperationContext,
  ): Promise<InventoryMovementDto>;
  listMovementsForSku(
    skuIdentifier: string,
    query: InventoryMovementsQueryDto,
  ): Promise<PaginatedInventoryMovementsResponse>;
}

export const INVENTORY_USE_CASES = Symbol('INVENTORY_USE_CASES');
