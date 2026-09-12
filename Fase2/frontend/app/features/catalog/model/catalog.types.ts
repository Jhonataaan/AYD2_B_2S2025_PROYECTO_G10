export interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string;
  icon?: string;
  productCount?: number;
}

export interface SkuVariant {
  id: string;
  code: string;
  name: string;
  attributes: Record<string, any>;
  imageUrl?: string;
  price: {
    amountMinor: number;
    currency: string;
    formatted: string;
  };
  active: boolean;
}

export interface ProductSummary {
  id: string;
  name: string;
  slug: string;
  description: string;
  brand?: string;
  imageUrl?: string;
  category: {
    id: string;
    name: string;
    slug: string;
    icon?: string;
  };
  primarySku: {
    id: string;
    code: string;
    name: string;
  };
  price: {
    amountMinor: number;
    currency: string;
    formatted: string;
  };
  active: boolean;
}

export interface ProductDetail {
  id: string;
  name: string;
  slug: string;
  description: string;
  brand?: string;
  imageUrl?: string;
  category: {
    id: string;
    name: string;
    slug: string;
    icon?: string;
  };
  skus: SkuVariant[];
  active: boolean;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface CatalogQueryFilters {
  q?: string;
  category?: string;
  sort?: 'newest' | 'price_asc' | 'price_desc' | 'name_asc';
  page?: number;
  limit?: number;
}

export interface PaginatedProductsResponse {
  data: ProductSummary[];
  meta: PaginationMeta;
}
