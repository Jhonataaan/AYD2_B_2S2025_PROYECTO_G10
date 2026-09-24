'use client';

import React from 'react';
import Link from 'next/link';

interface ProductBreadcrumbProps {
  productName: string;
  categoryName?: string;
  categorySlug?: string;
}

export function ProductBreadcrumb({
  productName,
  categoryName = 'Categoría',
  categorySlug,
}: ProductBreadcrumbProps) {
  return (
    <nav aria-label="Ruta de navegación" className="flex items-center gap-2 text-xs text-slate-500">
      <Link href="/products" className="hover:text-slate-900 transition">
        Tienda
      </Link>
      <span>/</span>
      <Link
        href={categorySlug ? `/products?category=${categorySlug}` : '/products'}
        className="hover:text-slate-900 transition"
      >
        {categoryName}
      </Link>
      <span>/</span>
      <span className="font-semibold text-slate-900 line-clamp-1">{productName}</span>
    </nav>
  );
}
