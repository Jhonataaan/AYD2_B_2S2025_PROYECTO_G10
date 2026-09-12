'use client';

import React from 'react';
import Link from 'next/link';

export function ProductNotFoundState() {
  return (
    <div className="mx-auto max-w-2xl py-16 text-center space-y-4">
      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-amber-50 text-amber-600">
        <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
          />
        </svg>
      </div>
      <h1 className="text-2xl font-bold text-slate-900">Producto no encontrado</h1>
      <p className="text-sm text-slate-500">
        El producto solicitado no existe o no se encuentra activo en el catálogo de MegaStore.
      </p>
      <div className="pt-2">
        <Link
          href="/products"
          className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800"
        >
          ← Volver al catálogo de productos
        </Link>
      </div>
    </div>
  );
}
