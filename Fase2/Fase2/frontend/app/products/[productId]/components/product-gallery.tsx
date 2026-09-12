'use client';

import React from 'react';
import type { ProductDetail } from '../../../features/catalog';
import { ProductIcon } from '../../../ui/product-icon';

interface ProductGalleryProps {
  product: ProductDetail;
  selectedIndex: number;
  onSelectIndex: (index: number) => void;
}

export function ProductGallery({
  product,
  selectedIndex,
  onSelectIndex,
}: ProductGalleryProps) {
  const skusCount = product.skus?.length || 1;
  const thumbCount = Math.max(3, Math.min(skusCount, 3));

  return (
    <div className="flex flex-col sm:flex-row gap-4 lg:col-span-7">
      {/* Thumbnail list (Mockup strip) */}
      <div className="flex sm:flex-col gap-3 order-2 sm:order-1">
        {Array.from({ length: thumbCount }).map((_, idx) => {
          const isSelectedThumb = idx === selectedIndex;
          return (
            <button
              key={idx}
              type="button"
              onClick={() => onSelectIndex(idx < skusCount ? idx : 0)}
              className={`flex h-16 w-16 items-center justify-center rounded-2xl border transition ${
                isSelectedThumb
                  ? 'border-slate-800 bg-white shadow-sm ring-2 ring-slate-800/10'
                  : 'border-slate-200 bg-slate-50 hover:bg-white'
              }`}
            >
              <ProductIcon
                icon={product.imageUrl || product.slug}
                className="h-7 w-7 text-slate-700"
              />
            </button>
          );
        })}
      </div>

      {/* Large Main Product Box */}
      <div className="relative flex min-h-[380px] sm:min-h-[440px] flex-1 items-center justify-center rounded-3xl bg-slate-100/80 p-8 order-1 sm:order-2">
        <div className="flex h-56 w-56 items-center justify-center rounded-full bg-white shadow-sm">
          <ProductIcon
            icon={product.imageUrl || product.slug}
            className="h-28 w-28 text-slate-800"
          />
        </div>

        <div className="absolute bottom-4 flex items-center gap-1.5 rounded-full bg-white/90 backdrop-blur px-3 py-1 text-[11px] font-medium text-slate-600 shadow-sm border border-slate-200/50">
          <svg className="h-3.5 w-3.5 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v6m3-3H7"
            />
          </svg>
          <span>Selecciona una imagen para ampliar</span>
        </div>
      </div>
    </div>
  );
}
