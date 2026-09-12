'use client';

import React from 'react';

interface CatalogSearchBarProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (e: React.FormEvent) => void;
}

export function CatalogSearchBar({
  value,
  onChange,
  onSubmit,
}: CatalogSearchBarProps) {
  return (
    <form onSubmit={onSubmit} className="relative">
      <div className="relative flex items-center">
        <span className="absolute inset-y-0 left-0 flex items-center pl-4 text-slate-400 pointer-events-none">
          <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
            />
          </svg>
        </span>
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Buscar productos, marcas o categorías..."
          className="w-full rounded-2xl border border-slate-200 bg-white py-3.5 pl-12 pr-28 text-sm text-slate-900 placeholder:text-slate-400 shadow-sm focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-500/10"
        />
        <button
          type="submit"
          className="absolute right-2 rounded-xl bg-slate-800 px-5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-900 active:scale-95"
        >
          Buscar
        </button>
      </div>
    </form>
  );
}
