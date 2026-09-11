'use client';

import React from 'react';

interface ActiveCartData {
  id: string;
  version: number;
  totalItems: number;
  totalAmount: number;
  formattedTotal: string;
  lastChannel: string;
  updatedAt: string;
}

interface CustomerCartPreviewCardProps {
  activeCart?: ActiveCartData;
}

export function CustomerCartPreviewCard({ activeCart }: CustomerCartPreviewCardProps) {
  return (
    <div className="rounded-3xl border border-slate-200/80 bg-white p-6 sm:p-8 shadow-sm">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-800">
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
            </svg>
          </div>
          <h2 className="text-lg font-bold text-slate-900">Estado del Carrito Unificado</h2>
        </div>

        {activeCart && activeCart.totalItems > 0 ? (
          <span className="rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-bold text-emerald-800">
            Sincronizado ({activeCart.lastChannel})
          </span>
        ) : (
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-500 font-medium">
            Sin productos en carrito
          </span>
        )}
      </div>

      <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-6 rounded-2xl bg-slate-50/70 p-5 border border-slate-100">
        <div>
          <span className="text-[11px] font-semibold text-slate-500">Cantidad de productos</span>
          <p className="text-2xl font-black text-slate-900 mt-0.5">
            {activeCart?.totalItems ?? 0} {activeCart?.totalItems === 1 ? 'ítem' : 'ítems'}
          </p>
        </div>

        <div>
          <span className="text-[11px] font-semibold text-slate-500">Total acumulado</span>
          <p className="text-2xl font-black text-slate-900 mt-0.5">
            {activeCart?.formattedTotal || 'Q 0.00'}
          </p>
        </div>

        <div>
          <span className="text-[11px] font-semibold text-slate-500">Último canal de modificación</span>
          <p className="text-sm font-bold text-slate-800 mt-1 font-mono">
            {activeCart?.lastChannel === 'CALL_CENTER' ? 'CALL_CENTER (Atención Telefónica)' : 'WEB (Tienda en Línea)'}
          </p>
        </div>
      </div>
    </div>
  );
}
