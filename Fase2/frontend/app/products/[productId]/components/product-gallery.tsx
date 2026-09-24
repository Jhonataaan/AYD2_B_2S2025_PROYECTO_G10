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
  const skus = product.skus || [];
  const currentSku = skus[selectedIndex] || skus[0];
  const activeImageUrl = currentSku?.imageUrl || product.imageUrl || product.slug;

  // Build array of items for thumbnail strip
  const displayItems = skus.length > 0 ? skus : [{ id: 'default', imageUrl: product.imageUrl, name: product.name }];

  return (
    <div className="flex flex-col sm:flex-row gap-4 lg:col-span-7">
      {/* Thumbnail list (Variant strip) */}
      <div className="flex sm:flex-col gap-3 order-2 sm:order-1 overflow-x-auto sm:overflow-visible pb-2 sm:pb-0">
        {displayItems.map((sku, idx) => {
          const isSelectedThumb = idx === selectedIndex;
          const thumbUrl = sku.imageUrl || product.imageUrl || product.slug;
          return (
            <button
              key={sku.id || idx}
              type="button"
              onClick={() => onSelectIndex(idx)}
              title={sku.name || product.name}
              className={`relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-2 transition-all ${
                isSelectedThumb
                  ? 'border-slate-900 bg-white shadow-md ring-2 ring-slate-900/10 scale-105'
                  : 'border-slate-200 bg-slate-50 hover:border-slate-400 hover:bg-white'
              }`}
            >
              <ProductIcon
                icon={thumbUrl}
                className="h-full w-full object-cover rounded-xl"
              />
            </button>
          );
        })}
      </div>

      {/* Large Main Product Display Box */}
      <div className="group relative flex min-h-[380px] sm:min-h-[440px] flex-1 items-center justify-center overflow-hidden rounded-3xl bg-slate-100/90 p-6 order-1 sm:order-2 border border-slate-200/70 shadow-inner">
        <div className="relative flex h-full w-full max-h-[380px] items-center justify-center">
          <ProductIcon
            icon={activeImageUrl}
            className="max-h-[360px] w-full object-contain rounded-2xl drop-shadow-md transition-all duration-300 transform group-hover:scale-[1.03]"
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
          <span>{currentSku?.name || product.name}</span>
        </div>
      </div>
    </div>
  );
}
