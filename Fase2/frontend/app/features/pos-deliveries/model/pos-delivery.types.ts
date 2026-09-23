export const POS_DELIVERY_STATUSES = [
  'PENDING',
  'PROCESSING',
  'RETRY_SCHEDULED',
  'SUCCESS',
  'DEAD_LETTER',
] as const;
export type PosDeliveryStatus = (typeof POS_DELIVERY_STATUSES)[number];

export interface PosDelivery {
  id: string;
  eventId: string;
  storeId: string;
  movementId: string | null;
  skuId: string | null;
  skuCode: string | null;
  productName: string | null;
  ack: boolean;
  ackedAt: string | null;
  outboxJobId: string;
  status: PosDeliveryStatus;
  attemptsInCycle: number;
  nextAttemptAt: string | null;
  lastErrorSanitized: string | null;
  correlationId: string;
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedPosDeliveries {
  data: PosDelivery[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

export interface PosDeliveriesQueryFilters {
  status?: PosDeliveryStatus;
  storeId?: string;
  sku?: string;
  page?: number;
  limit?: number;
}
