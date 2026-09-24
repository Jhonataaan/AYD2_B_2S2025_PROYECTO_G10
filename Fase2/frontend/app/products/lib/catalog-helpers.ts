import type { CatalogQueryFilters } from '../../features/catalog';

export type SortOption = 'newest' | 'price_asc' | 'price_desc' | 'name_asc';

export const SORT_OPTIONS: { label: string; value: SortOption }[] = [
  { label: 'Más recientes', value: 'newest' },
  { label: 'Menor precio', value: 'price_asc' },
  { label: 'Mayor precio', value: 'price_desc' },
  { label: 'Nombre A-Z', value: 'name_asc' },
];

export function buildCatalogUrlParams(filters: CatalogQueryFilters): string {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.category) params.set('category', filters.category);
  if (filters.sort && filters.sort !== 'newest') params.set('sort', filters.sort);
  if (filters.page && filters.page > 1) params.set('page', filters.page.toString());
  return params.toString();
}
