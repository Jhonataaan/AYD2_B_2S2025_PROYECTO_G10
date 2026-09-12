import type { Category } from '../../domain/category.js';
import type { Product } from '../../domain/product.js';
import type { FindProductsInput } from '../inputs/find-products.input.js';

export const CATALOG_REPOSITORY = Symbol('CATALOG_REPOSITORY');

export interface PaginatedProductsResult {
  items: Product[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface CatalogRepositoryPort {
  findProducts(input: FindProductsInput): Promise<PaginatedProductsResult>;
  findProductByIdOrSlug(idOrSlug: string): Promise<Product | null>;
  findAllCategories(): Promise<Category[]>;
}
