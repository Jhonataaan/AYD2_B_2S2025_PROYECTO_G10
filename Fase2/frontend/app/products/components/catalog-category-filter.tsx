'use client';

import React from 'react';
import type { Category } from '../../features/catalog';
import { ProductIcon } from '../../ui/product-icon';

interface CatalogCategoryFilterProps {
  categories: Category[];
  selectedCategory: string;
  onSelectCategory: (slug: string) => void;
}

export function CatalogCategoryFilter({
  categories,
  selectedCategory,
  onSelectCategory,
}: CatalogCategoryFilterProps) {
  return (
    <div className="rounded-3xl border border-slate-200/90 bg-white p-6 shadow-sm">
      <h2 className="text-base font-bold text-slate-900 mb-4">Categorías</h2>

      <div className="space-y-1.5">
        <button
          type="button"
          onClick={() => onSelectCategory('')}
          className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-xs font-semibold transition ${
            selectedCategory === ''
              ? 'bg-slate-100 text-slate-950 font-bold'
              : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
          }`}
        >
          <span>Todas las categorías</span>
        </button>

        {categories.map((cat) => {
          const isSelected = selectedCategory === cat.slug;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => onSelectCategory(cat.slug)}
              className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-xs transition ${
                isSelected
                  ? 'bg-slate-100 text-slate-950 font-bold'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <ProductIcon icon={cat.icon || cat.slug} className="h-4 w-4" />
                <span>{cat.name}</span>
              </div>
              {cat.productCount !== undefined && (
                <span className="text-[11px] text-slate-400">{cat.productCount}</span>
              )}
            </button>
          );
        })}
      </div>

      <div className="mt-6 pt-5 border-t border-slate-100">
        <div className="flex items-center gap-2 rounded-xl bg-emerald-50/70 p-2.5 text-xs font-semibold text-emerald-800">
          <span className="flex h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
          <span>Disponible cerca de mí</span>
        </div>
      </div>
    </div>
  );
}
