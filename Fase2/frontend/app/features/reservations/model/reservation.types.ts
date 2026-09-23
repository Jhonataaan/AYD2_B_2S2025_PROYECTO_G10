export const RESERVATION_STATUSES = [
  'ACTIVE',
  'CONSUMED',
  'RELEASED',
  'EXPIRED',
] as const;
export type ReservationStatus = (typeof RESERVATION_STATUSES)[number];

export interface ReservationItem {
  skuId: string;
  skuCode: string;
  productName: string;
  quantity: number;
  locationId: string;
}

export interface Reservation {
  id: string;
  status: ReservationStatus;
  expiresAt: string;
  cartId: string | null;
  customerId: string;
  channel: 'WEB' | 'CALL_CENTER';
  items: ReservationItem[];
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedReservations {
  data: Reservation[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

export interface ReservationsQueryFilters {
  status?: ReservationStatus;
  customerId?: string;
  sku?: string;
  orderId?: string;
  page?: number;
  limit?: number;
}
