export const SHIPMENT_DISPATCH_JOB_TYPE = 'SHIPMENT_DISPATCH';

export type ShipmentStatus =
  | 'GUIDE_PENDING'
  | 'PREPARING'
  | 'IN_TRANSIT'
  | 'DELIVERED'
  | 'INCIDENT';

export type ShipmentMethod = 'DELIVERY' | 'PICKUP';

export interface ShipmentItemDto {
  id: string;
  shipmentId: string;
  orderItemId?: string | null;
  skuId: string;
  skuCode: string;
  quantity: number;
}

export interface TrackingEventDto {
  id: string;
  shipmentId: string;
  eventId: string;
  status: ShipmentStatus;
  location?: string | null;
  description: string;
  timestamp: string;
  rawPayload?: Record<string, unknown>;
  createdAt: string;
}

export interface ShipmentSummaryDto {
  id: string;
  orderId: string;
  originLocationId: string;
  originLocationName?: string;
  method: ShipmentMethod;
  trackingNumber?: string | null;
  externalShipmentId?: string | null;
  status: ShipmentStatus;
  recipientName: string;
  shippingAddress: string;
  phone: string;
  totalItems: number;
  createdAt: string;
  updatedAt: string;
}

export interface ShipmentDetailDto extends ShipmentSummaryDto {
  items: ShipmentItemDto[];
  trackingEvents: TrackingEventDto[];
  metadata: Record<string, unknown>;
}

export interface ShipmentFilterQueryDto {
  status?: ShipmentStatus;
  method?: ShipmentMethod;
  search?: string;
  page?: number;
  limit?: number;
}

export interface PaginatedShipmentsResponse {
  data: ShipmentSummaryDto[];
  total: number;
  page: number;
  limit: number;
}

export interface ShipmentDispatchJobPayload {
  shipmentId: string;
  orderId: string;
  originLocationId: string;
  recipientName: string;
  address: string;
  phone: string;
  idempotencyKey: string;
  correlationId?: string;
}

export interface LogiExpressWebhookDto {
  eventId: string;
  trackingId?: string;
  shipmentId?: string;
  externalShipmentId?: string;
  status: string;
  timestamp: string;
  location?: string;
  reason?: string;
  description?: string;
}
