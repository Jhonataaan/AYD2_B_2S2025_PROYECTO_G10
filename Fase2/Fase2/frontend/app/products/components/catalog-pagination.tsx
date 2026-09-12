'use client';

import React from 'react';
import type { PaginationMeta } from '../../features/catalog';

interface CatalogPaginationProps {
  meta: PaginationMeta;
  onPageChange: (page: number) => void;
}

export function CatalogPagination({ meta, onPageChange }: CatalogPaginationProps) {
  if (meta.totalPages <= 1) return null;

  return (
    <div className="flex items-center justify-between border-t border-slate-200 pt-6">
      <button
        type="button"
        disabled={meta.page <= 1}
        onClick={() => onPageChange(Math.max(1, meta.page - 1))}
        className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"
      >
        ← Anterior
      </button>

      <span className="text-xs font-medium text-slate-600">
        Página <span className="font-bold text-slate-900">{meta.page}</span> de{' '}
        <span className="font-bold text-slate-900">{meta.totalPages}</span>
      </span>

      <button
        type="button"
        disabled={meta.page >= meta.totalPages}
        onClick={() => onPageChange(Math.min(meta.totalPages, meta.page + 1))}
        className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"
      >
        Siguiente →
      </button>
    </div>
  );
}
