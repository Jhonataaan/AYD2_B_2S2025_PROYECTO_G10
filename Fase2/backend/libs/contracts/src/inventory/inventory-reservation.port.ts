import type { CartSnapshot } from '../cart/cart-snapshot.js';
import type { OperationContext } from '../common/operation-context.js';

export const INVENTORY_RESERVATION_PORT = Symbol('INVENTORY_RESERVATION_PORT');

export interface InventoryReservationItem {
  skuId: string;
  quantity: number;
  locationId: string;
}

export type ReservationStatus = 'ACTIVE' | 'CONSUMED' | 'RELEASED' | 'EXPIRED';

export interface InventoryReservation {
  reservationId: string;
  status: 'ACTIVE' | 'CONSUMED' | 'RELEASED' | 'EXPIRED';
  expiresAt: string;
  items: InventoryReservationItem[];
}

export interface InventoryReservationPort {
  reserve(
    cart: CartSnapshot,
    ttlSeconds: number,
    context: OperationContext,
  ): Promise<InventoryReservation>;
  consume(reservationId: string, context: OperationContext): Promise<void>;
  release(reservationId: string, context: OperationContext): Promise<void>;
}
