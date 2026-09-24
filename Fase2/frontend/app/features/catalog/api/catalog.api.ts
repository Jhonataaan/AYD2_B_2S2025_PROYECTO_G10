import { apiClient } from '../../../shared/http/api-client';
import type {
  Category,
  CatalogQueryFilters,
  PaginatedProductsResponse,
  ProductDetail,
} from '../model/catalog.types';

export async function fetchProducts(
  filters?: CatalogQueryFilters,
): Promise<PaginatedProductsResponse> {
  const params: Record<string, string> = {};
  if (filters?.q) params.q = filters.q;
  if (filters?.category) params.category = filters.category;
  if (filters?.sort) params.sort = filters.sort;
  if (filters?.page) params.page = filters.page.toString();
  if (filters?.limit) params.limit = filters.limit.toString();

  const { data } = await apiClient.get<PaginatedProductsResponse>('/products', {
    params,
  });
  return data;
}

export async function fetchCategories(): Promise<Category[]> {
  const { data } = await apiClient.get<Category[]>('/products/categories');
  return data;
}

export async function fetchProductById(id: string): Promise<ProductDetail> {
  const { data } = await apiClient.get<ProductDetail>(`/products/${encodeURIComponent(id)}`);
  return data;
}
