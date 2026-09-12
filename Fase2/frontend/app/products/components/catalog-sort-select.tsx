'use client';

import React from 'react';
import { SORT_OPTIONS, type SortOption } from '../lib/catalog-helpers';

interface CatalogSortSelectProps {
  value: SortOption;
  onChange: (value: SortOption) => void;
}

export function CatalogSortSelect({ value, onChange }: CatalogSortSelectProps) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs text-slate-500 font-medium">Ordenar por:</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as SortOption)}
        aria-label="Criterio de ordenamiento"
        className="rounded-xl border border-slate-200 bg-white py-1.5 px-3 text-xs font-semibold text-slate-800 shadow-sm focus:border-slate-500 focus:outline-none"
      >
        {SORT_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}
