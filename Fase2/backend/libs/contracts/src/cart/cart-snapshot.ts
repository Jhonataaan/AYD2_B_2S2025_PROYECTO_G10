import type { Money } from '../common/operation-context.js';
import type { ProductRef } from '../products/product-ref.js';

export interface CartSnapshotItem {
  product: ProductRef;
  quantity: number;
  subtotal: Money;
}

export interface CartSnapshot {
  cartId: string;
  customerId: string;
  channel: 'WEB' | 'CALL_CENTER';
  version: number;
  items: CartSnapshotItem[];
  total: Money;
  capturedAt: string;
}
