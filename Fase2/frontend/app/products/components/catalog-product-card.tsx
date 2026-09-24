'use client';

import React from 'react';
import Link from 'next/link';
import type { ProductSummary } from '../../features/catalog';
import { ProductIcon } from '../../ui/product-icon';

interface CatalogProductCardProps {
  product: ProductSummary;
}

export function CatalogProductCard({ product }: CatalogProductCardProps) {
  const categoryName = product.category?.name || 'General';
  const priceFormatted = product.price?.formatted || 'Q 0.00';
  const skuCode = product.primarySku?.code || 'SKU-000';
  const iconName = product.imageUrl || product.category?.icon || product.slug;

  return (
    <div className="group flex flex-col justify-between rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm transition hover:border-slate-300 hover:shadow-md">
      <div className="flex flex-col sm:flex-row gap-5">
        {/* Visual thumbnail */}
        <div className="relative flex h-36 w-full sm:w-36 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-slate-100 transition group-hover:scale-[1.02]">
          <ProductIcon icon={iconName} className="h-full w-full object-cover rounded-2xl" />
        </div>

        {/* Info */}
        <div className="flex flex-1 flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                {categoryName}
              </span>
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-mono text-slate-500">
                {skuCode}
              </span>
            </div>

            <h3 className="mt-1 text-base font-bold text-slate-900 line-clamp-1 group-hover:text-slate-700 transition">
              {product.name}
            </h3>

            <div className="mt-3 text-lg font-extrabold text-slate-900">
              {priceFormatted}
            </div>

            <div className="mt-1 flex items-center gap-1.5 text-xs text-emerald-700 font-medium">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              <span>Disponible hoy</span>
            </div>
          </div>
        </div>
      </div>

      {/* Button link to product detail */}
      <div className="mt-5 pt-3 border-t border-slate-100">
        <Link
          href={`/products/${product.slug || product.id}`}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-100 py-2.5 text-xs font-semibold text-slate-800 transition hover:bg-slate-200 active:scale-[0.99]"
        >
          <span>Ver producto</span>
          <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
          </svg>
        </Link>
      </div>
    </div>
  );
}
