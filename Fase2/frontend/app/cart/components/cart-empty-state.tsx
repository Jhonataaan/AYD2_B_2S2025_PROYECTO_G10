'use client';

import React from 'react';
import Link from 'next/link';

export function CartEmptyState() {
  return (
    <div className="mx-auto max-w-xl rounded-3xl border border-dashed border-slate-300 bg-white p-12 text-center space-y-5 my-8">
      <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
        <svg className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.5}
            d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z"
          />
        </svg>
      </div>

      <div className="space-y-1">
        <h2 className="text-xl font-bold text-slate-900">Tu carrito está vacío</h2>
        <p className="text-xs sm:text-sm text-slate-500 max-w-sm mx-auto">
          Explora nuestro catálogo de productos omnicanal y agrega los artículos que deseas adquirir.
        </p>
      </div>

      <div className="pt-2">
        <Link
          href="/products"
          className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-6 py-3 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800"
        >
          <span>Explorar catálogo de productos</span>
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
          </svg>
        </Link>
      </div>
    </div>
  );
}
