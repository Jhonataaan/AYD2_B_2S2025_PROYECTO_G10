'use client';

import React from 'react';
import type { ProductSummary } from '../../features/catalog';
import { CatalogProductCard } from './catalog-product-card';

interface CatalogProductGridProps {
  products: ProductSummary[];
}

export function CatalogProductGrid({ products }: CatalogProductGridProps) {
  return (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
      {products.map((product) => (
        <CatalogProductCard key={product.id} product={product} />
      ))}
    </div>
  );
}
