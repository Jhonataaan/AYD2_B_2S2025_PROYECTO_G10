export type LogiExpressShipmentStatus =
  | "CREATED"
  | "IN_TRANSIT"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "REJECTED"
  | "FAILED";

export interface LogiExpressShipmentItem {
  sku?: string;
  quantity?: number;
  description?: string;
}

export interface ShipmentRecord {
  id: string;
  trackingId: string;
  orderId: string;
  originLocationId?: string;
  recipientName: string;
  address: string;
  city?: string;
  department?: string;
  phone: string;
  status: LogiExpressShipmentStatus;
  items?: LogiExpressShipmentItem[];
  idempotencyKey?: string;
  createdAt: string;
  updatedAt: string;
}

export interface WebhookRecord {
  eventId: string;
  eventType: string;
  shipmentId: string;
  trackingId: string;
  orderId: string;
  status: LogiExpressShipmentStatus;
  timestamp: string;
  signature: string;
  reason?: string;
  isDuplicate?: boolean;
  isOutOfOrder?: boolean;
  sentAt: string;
}

export interface PaginatedResult<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
