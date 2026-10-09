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

export interface Money {
  amountMinor: number;
  currency: string;
}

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
  shipmentStatus?: 'GUIDE_PENDING' | 'PREPARING' | 'IN_TRANSIT' | 'DELIVERED' | 'INCIDENT' | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedOrdersResultDto {
  items: OrderSummaryDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
