'use client';

import React from 'react';

interface CartSummaryData {
  totalItems: number;
  subtotal: {
    formatted: string;
  };
  total: {
    formatted: string;
  };
  version: number;
}

interface AssistedCartSummaryProps {
  cart: CartSummaryData | null;
  onCloseSession: () => void;
}

export function AssistedCartSummary({ cart, onCloseSession }: AssistedCartSummaryProps) {
  return (
    <div className="rounded-3xl border border-slate-200/80 bg-white p-6 shadow-sm space-y-5">
      <h3 className="text-base font-bold text-slate-900 border-b border-slate-100 pb-3">
        Resumen de la Orden
      </h3>

      <div className="space-y-3 text-xs">
        <div className="flex justify-between text-slate-600">
          <span>Subtotal ({cart?.totalItems ?? 0} {cart?.totalItems === 1 ? 'producto' : 'productos'})</span>
          <span className="font-bold text-slate-900">{cart?.subtotal.formatted || 'Q 0.00'}</span>
        </div>

        <div className="flex justify-between text-slate-600">
          <span>Canal registrado</span>
          <span className="font-bold text-slate-900 font-mono text-[11px]">CALL_CENTER</span>
        </div>

        <div className="flex justify-between text-slate-600">
          <span>Versión de concurrencia</span>
          <span className="font-mono text-slate-500">v{cart?.version ?? 1}</span>
        </div>

        <div className="border-t border-slate-100 pt-3 flex justify-between items-baseline text-sm">
          <span className="font-bold text-slate-900">Total estimado</span>
          <span className="text-2xl font-black text-slate-900">{cart?.total.formatted || 'Q 0.00'}</span>
        </div>
      </div>

      <button
        type="button"
        onClick={onCloseSession}
        className="w-full rounded-xl bg-slate-900 py-3 text-xs font-bold uppercase tracking-wider text-white hover:bg-slate-800 transition shadow-sm text-center active:scale-[0.99]"
      >
        Completar y Cerrar Atención
      </button>
    </div>
  );
}
