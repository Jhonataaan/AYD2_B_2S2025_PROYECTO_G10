export const LOGIEXPRESS_SCENARIOS = [
  'SUCCESS',
  'ADDRESS_REJECTED',
  'HTTP_500',
  'TIMEOUT_AFTER_GUIDE',
  'DUPLICATE_WEBHOOK',
  'OUT_OF_ORDER_WEBHOOK',
  'BAD_SIGNATURE',
  'FAIL_FIRST_N',
] as const;

export type LogiExpressScenarioType = (typeof LOGIEXPRESS_SCENARIOS)[number];

export interface LogiExpressScenarioState {
  scenario: LogiExpressScenarioType;
  delayMs: number;
  affectedRequests: number | null;
  failureCount: number;
  updatedAt: string;
}

export interface SetLogiExpressScenarioRequest {
  scenario: LogiExpressScenarioType;
  delayMs?: number;
  affectedRequests?: number | null;
}

export type LogiExpressShipmentStatus =
  | 'CREATED'
  | 'IN_TRANSIT'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'REJECTED'
  | 'FAILED';

export interface LogiExpressShipmentItem {
  sku?: string;
  quantity?: number;
  description?: string;
}

export interface LogiExpressShipmentDto {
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

export interface CreateLogiExpressShipmentDto {
  orderId: string;
  originLocationId?: string;
  recipientName: string;
  address: string;
  city?: string;
  department?: string;
  phone: string;
  items?: LogiExpressShipmentItem[];
}

export interface UpdateLogiExpressShipmentStatusDto {
  status: LogiExpressShipmentStatus;
  reason?: string;
  location?: string;
}

export interface LogiExpressWebhookEventDto {
  eventId: string;
  eventType: string;
  shipmentId: string;
  trackingId: string;
  orderId: string;
  status: LogiExpressShipmentStatus;
  timestamp: string;
  signature: string;
  isDuplicate?: boolean;
  isOutOfOrder?: boolean;
}

export interface LogiExpressWebhookVerificationResult {
  valid: boolean;
  sanitizedSignature: string;
  receivedTimestamp?: string;
  computedSignature?: string;
  error?: string;
}

export interface LogiExpressSimulatorHealth {
  status: 'ok' | 'degraded' | 'error';
  service: string;
  timestamp: string;
  activeScenario: LogiExpressScenarioType;
  totalShipments: number;
  totalWebhooksSent: number;
}

export interface PaginatedLogiExpressShipmentsResponse {
  data: LogiExpressShipmentDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface PaginatedLogiExpressWebhooksResponse {
  data: LogiExpressWebhookEventDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
