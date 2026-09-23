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

export interface SetLogiExpressScenarioInput {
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

export interface LogiExpressShipmentRecord {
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

export interface LogiExpressWebhookRecord {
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

export interface LogiExpressSimulatorHealth {
  status: 'ok' | 'degraded' | 'error';
  service: string;
  timestamp: string;
  activeScenario: LogiExpressScenarioType;
  totalShipments: number;
  totalWebhooksSent: number;
}

export interface PaginatedLogiExpressShipments {
  data: LogiExpressShipmentRecord[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface PaginatedLogiExpressWebhooks {
  data: LogiExpressWebhookRecord[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
