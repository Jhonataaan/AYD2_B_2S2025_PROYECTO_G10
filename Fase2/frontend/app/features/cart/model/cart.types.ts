export interface CartPrice {
  amount: number;
  currency: string;
  formatted: string;
}

export interface CartItem {
  id: string;
  skuId: string;
  skuCode: string;
  productName: string;
  productSlug: string;
  brand?: string;
  attributes: Record<string, string>;
  imageUrl?: string;
  unitPrice: CartPrice;
  quantity: number;
  subtotal: CartPrice;
}

export interface Cart {
  id: string;
  customerId: string;
  channel: 'WEB' | 'CALL_CENTER';
  version: number;
  items: CartItem[];
  subtotal: CartPrice;
  total: CartPrice;
  totalItems: number;
  updatedAt: string;
}

export interface AddCartItemInput {
  skuId?: string;
  skuCode?: string;
  quantity: number;
  expectedVersion?: number;
}

export interface UpdateCartItemInput {
  quantity: number;
  expectedVersion?: number;
}
