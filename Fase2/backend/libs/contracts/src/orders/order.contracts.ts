import type { Money } from '../common/operation-context.js';

export type OrderStatus =
  | 'PENDING_PAYMENT'
  | 'CREDIT_PENDING'
  | 'PAYMENT_UNKNOWN'
  | 'PAID'
  | 'PENDING_FISCAL'
  | 'CONFIRMED'
  | 'PREPARING'
  | 'IN_TRANSIT'
  | 'DELIVERED'
  | 'CANCELED'
  | 'REFUNDED';

export type OrderChannel = 'WEB' | 'CALL_CENTER' | 'STORE' | 'POS';

export interface OrderItemDto {
  id: string;
  skuId: string;
  sku: string;
  productName: string;
  quantity: number;
  unitPrice: Money;
  unitPriceFormatted?: string;
  subtotal: Money;
  subtotalFormatted?: string;
  attributes?: Record<string, string>;
}

export interface OrderStatusHistoryDto {
  id: string;
  orderId: string;
  previousStatus: OrderStatus | null;
  newStatus: OrderStatus;
  actorId: string;
  actorRole: string;
  reason?: string;
  correlationId: string;
  createdAt: string;
}

export interface OrderDto {
  id: string;
  orderNumber: string;
  customerId: string;
  channel: OrderChannel;
  reservationId?: string;
  total: Money;
  totalFormatted?: string;
  status: OrderStatus;
  items: OrderItemDto[];
  history: OrderStatusHistoryDto[];
  createdAt: string;
  updatedAt: string;
}

export interface OrderSummaryDto {
  id: string;
  orderNumber: string;
  customerId: string;
  channel: OrderChannel;
  total: Money;
  totalFormatted?: string;
  status: OrderStatus;
  itemsCount: number;
  shipmentStatus?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OrderTimelineItem {
  status: OrderStatus;
  timestamp: string;
  reason?: string;
}

export interface OrderStatusDto {
  orderId: string;
  orderNumber: string;
  status: OrderStatus;
  updatedAt: string;
  timeline: OrderTimelineItem[];
}

export interface CreateOrderDto {
  cartId: string;
  reservationId?: string;
}

export interface OrderQueryDto {
  status?: OrderStatus;
  page?: number;
  limit?: number;
}

export interface SupportOrderSearchQueryDto {
  query?: string;
  status?: OrderStatus;
  page?: number;
  limit?: number;
}

export interface PaginatedOrdersResultDto {
  items: OrderSummaryDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
