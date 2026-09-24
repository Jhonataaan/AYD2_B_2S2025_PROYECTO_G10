export const LOCATION_TYPES = ['STORE', 'DC'] as const;
export type LocationType = (typeof LOCATION_TYPES)[number];

export const MOVEMENT_TYPES = ['INBOUND', 'OUTBOUND', 'ADJUSTMENT'] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

// El backend acepta cualquier ubicación activa; esta lista solo alimenta el
// selector del formulario y replica la convención STORE-01..32/DC-01..02
// ya usada en el simulador POS (SGO2-10).
export const STORE_LOCATION_IDS = Array.from(
  { length: 32 },
  (_, index) => `STORE-${String(index + 1).padStart(2, '0')}`,
);
export const DC_LOCATION_IDS = ['DC-01', 'DC-02'];
export const ALL_LOCATION_IDS = [...STORE_LOCATION_IDS, ...DC_LOCATION_IDS];

export interface InventoryLocation {
  id: string;
  name: string;
  type: LocationType;
}

export interface InventoryProductRef {
  productId: string;
  skuId: string;
  sku: string;
  name: string;
  unitPrice: { amountMinor: number; currency: string };
  attributes?: Record<string, string>;
}

export interface InventoryBalance {
  location: InventoryLocation;
  physical: number;
  reserved: number;
  available: number;
  updatedAt: string;
}

export interface InventoryBalanceRow extends InventoryBalance {
  skuId: string;
  skuCode: string;
  product: InventoryProductRef;
}

export interface PaginatedInventoryBalances {
  data: InventoryBalanceRow[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

export interface SkuAvailability {
  skuId: string;
  skuCode: string;
  product: InventoryProductRef;
  totalPhysical: number;
  totalReserved: number;
  totalAvailable: number;
  balances: InventoryBalance[];
}

export interface InventoryMovement {
  id: string;
  skuId: string;
  skuCode: string;
  locationId: string;
  type: MovementType;
  quantity: number;
  reason: string;
  actorId: string | null;
  actorSystem: string | null;
  correlationId: string;
  idempotencyKey: string;
  physicalAfter: number;
  reservedAfter: number;
  availableAfter: number;
  createdAt: string;
}

export interface PaginatedInventoryMovements {
  data: InventoryMovement[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

export interface InventoryQueryFilters {
  q?: string;
  locationId?: string;
  locationType?: LocationType;
  page?: number;
  limit?: number;
}

export interface CreateInventoryMovementInput {
  skuId: string;
  locationId: string;
  type: MovementType;
  quantity: number;
  reason: string;
}
