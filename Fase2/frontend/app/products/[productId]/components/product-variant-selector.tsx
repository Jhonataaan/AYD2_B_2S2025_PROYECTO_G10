'use client';

import React from 'react';
import type { SkuVariant } from '../../../features/catalog';

interface ProductVariantSelectorProps {
  skus: SkuVariant[];
  selectedIndex: number;
  onSelectIndex: (index: number) => void;
}

export function ProductVariantSelector({
  skus,
  selectedIndex,
  onSelectIndex,
}: ProductVariantSelectorProps) {
  if (!skus || skus.length <= 1) return null;

  return (
    <div className="space-y-3 pt-2 border-t border-slate-100">
      <div className="text-xs font-bold text-slate-800">
        Selecciona tu variante:
      </div>
      <div className="flex flex-wrap gap-2.5">
        {skus.map((sku, index) => {
          const isSelected = index === selectedIndex;
          const colorHex = sku.attributes?.hex;
          const colorName = sku.attributes?.color;

          if (colorHex) {
            return (
              <button
                key={sku.id}
                type="button"
                onClick={() => onSelectIndex(index)}
                title={sku.name}
                className={`group flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  isSelected
                    ? 'border-slate-800 bg-white shadow-sm ring-2 ring-slate-800/10 text-slate-900'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-white'
                }`}
              >
                <span
                  className="h-4 w-4 rounded-full border border-black/10 shadow-inner"
                  style={{ backgroundColor: colorHex }}
                />
                <span>{colorName || sku.name}</span>
              </button>
            );
          }

          return (
            <button
              key={sku.id}
              type="button"
              onClick={() => onSelectIndex(index)}
              className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                isSelected
                  ? 'border-slate-800 bg-slate-900 text-white shadow-sm'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {sku.name || sku.code}
            </button>
          );
        })}
      </div>
    </div>
  );
}
