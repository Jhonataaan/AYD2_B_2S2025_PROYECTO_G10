import type { Money } from '../common/operation-context.js';

export interface ProductRef {
  productId: string;
  skuId: string;
  sku: string;
  name: string;
  unitPrice: Money;
  attributes?: Record<string, string>;
}
