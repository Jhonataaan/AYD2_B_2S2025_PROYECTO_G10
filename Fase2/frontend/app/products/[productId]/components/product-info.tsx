import React from 'react';
import type { ProductDetail, SkuVariant } from '../../../features/catalog';

interface ProductInfoProps {
  product: ProductDetail;
  selectedSku: SkuVariant | null;
}

export function ProductInfo({ product, selectedSku }: ProductInfoProps) {
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        {product.brand && (
          <span className="rounded-full bg-slate-100 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-700">
            {product.brand}
          </span>
        )}
        {selectedSku && (
          <span className="text-xs font-mono font-semibold text-slate-400">
            SKU {selectedSku.code}
          </span>
        )}
      </div>

      <h1 className="mt-2 text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
        {product.name}
      </h1>

      {/* Stars & Reviews */}
      <div className="mt-2 flex items-center gap-2">
        <div className="flex text-amber-400 text-sm">
          {'★'.repeat(5)}
        </div>
        <span className="text-xs font-semibold text-slate-700">4.8</span>
        <span className="text-xs text-slate-400">· 126 opiniones</span>
      </div>

      {/* Price Display */}
      <div className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900">
        {selectedSku?.price.formatted || 'Q 0.00'}
      </div>

      {/* Description */}
      <p className="mt-3 text-xs sm:text-sm text-slate-600 leading-relaxed">
        {product.description}
      </p>
    </div>
  );
}
