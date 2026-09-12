import type { Category } from './category.js';
import type { Sku } from './sku.js';

export interface Product {
  id: string;
  categoryId: string;
  name: string;
  slug: string;
  description: string;
  brand?: string | null;
  imageUrl?: string | null;
  active: boolean;
  category?: Category;
  skus?: Sku[];
  primarySku?: Sku;
  minPriceMinor?: number;
  priceCurrency?: string;
  createdAt: Date;
  updatedAt: Date;
}
