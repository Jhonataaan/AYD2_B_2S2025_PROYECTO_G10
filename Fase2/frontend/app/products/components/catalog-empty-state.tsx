'use client';

import React from 'react';

interface CatalogEmptyStateProps {
  onResetFilters: () => void;
}

export function CatalogEmptyState({ onResetFilters }: CatalogEmptyStateProps) {
  return (
    <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-12 text-center space-y-4">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
        <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
          />
        </svg>
      </div>
      <h3 className="text-lg font-bold text-slate-900">No encontramos productos</h3>
      <p className="max-w-md mx-auto text-xs text-slate-500">
        No hay resultados para tu búsqueda o filtro seleccionado. Intenta con otros términos o restablece los filtros.
      </p>
      <button
        type="button"
        onClick={onResetFilters}
        className="rounded-xl bg-slate-800 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-900"
      >
        Restablecer filtros
      </button>
    </div>
  );
}
