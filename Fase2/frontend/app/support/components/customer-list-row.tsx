'use client';

import React from 'react';
import Link from 'next/link';

interface CustomerItem {
  id: string;
  userId: string;
  email: string;
  fullName: string;
  identifier?: string;
  nit?: string;
  cui?: string;
  phone?: string;
  address?: string;
  createdAt: string;
  hasActiveCart: boolean;
  activeCartItemsCount: number;
  activeCartTotal: {
    amount: number;
    currency: string;
    formatted: string;
  };
}

interface CustomerListRowProps {
  customer: CustomerItem;
  isStartingSession: boolean;
  onQuickStartSession: (customerId: string) => void;
}

export function CustomerListRow({
  customer,
  isStartingSession,
  onQuickStartSession,
}: CustomerListRowProps) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 hover:bg-slate-50/70 transition">
      <div className="flex items-start gap-4">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-slate-800 font-extrabold text-sm border border-slate-200 shadow-inner">
          {customer.fullName.slice(0, 2).toUpperCase()}
        </div>

        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-bold text-slate-900 text-sm">{customer.fullName}</span>
            {customer.identifier && (
              <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-mono font-semibold text-slate-600">
                Carnet: {customer.identifier}
              </span>
            )}
            {customer.hasActiveCart ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                {customer.activeCartItemsCount} {customer.activeCartItemsCount === 1 ? 'ítem' : 'ítems'} ({customer.activeCartTotal.formatted})
              </span>
            ) : (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-500 font-medium">
                Carrito vacío
              </span>
            )}
          </div>

          {/* Contact Details with SVGs (no emojis) */}
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
            <span className="flex items-center gap-1">
              <svg className="h-3.5 w-3.5 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
              <span>{customer.email}</span>
            </span>

            {customer.phone && (
              <span className="flex items-center gap-1">
                <svg className="h-3.5 w-3.5 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                </svg>
                <span>{customer.phone}</span>
              </span>
            )}

            {customer.nit && (
              <span className="flex items-center gap-1">
                <span className="font-semibold text-slate-400">NIT:</span>
                <span>{customer.nit}</span>
              </span>
            )}

            {customer.cui && (
              <span className="flex items-center gap-1">
                <span className="font-semibold text-slate-400">CUI:</span>
                <span>{customer.cui}</span>
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
        <Link
          href={`/support/customers/${customer.id}`}
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition shadow-sm"
        >
          Ver Ficha
        </Link>

        <button
          type="button"
          disabled={isStartingSession}
          onClick={() => onQuickStartSession(customer.id)}
          className="flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 transition shadow-sm disabled:opacity-60"
        >
          {isStartingSession ? (
            <>
              <div className="h-3 w-3 animate-spin rounded-full border-2 border-white border-t-transparent" />
              <span>Iniciando...</span>
            </>
          ) : (
            <>
              <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
              </svg>
              <span>Atender Carrito</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
