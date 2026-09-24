'use client';

import React from 'react';

interface CustomerData {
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
}

interface CustomerProfileCardProps {
  customer: CustomerData;
  sessionNotes: string;
  onNotesChange: (notes: string) => void;
  onStartSession: (e: React.FormEvent) => Promise<void>;
  isStartingSession: boolean;
}

export function CustomerProfileCard({
  customer,
  sessionNotes,
  onNotesChange,
  onStartSession,
  isStartingSession,
}: CustomerProfileCardProps) {
  return (
    <div className="rounded-3xl border border-slate-200/80 bg-white p-6 sm:p-8 shadow-sm">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-6">
        <div className="flex items-start gap-4">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-3xl bg-slate-800 text-white font-black text-xl shadow-md">
            {customer.fullName.slice(0, 2).toUpperCase()}
          </div>

          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl font-black tracking-tight text-slate-900">
                {customer.fullName}
              </h1>
              {customer.identifier && (
                <span className="rounded-md bg-slate-100 px-2.5 py-0.5 text-xs font-mono font-bold text-slate-700">
                  Carnet: {customer.identifier}
                </span>
              )}
              <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                Cliente Registrado
              </span>
            </div>

            <p className="text-xs text-slate-500">
              Registrado el {new Date(customer.createdAt).toLocaleDateString('es-GT', { dateStyle: 'long' })}
            </p>
          </div>
        </div>

        {/* Start Session Form */}
        <form onSubmit={onStartSession} className="flex flex-col gap-2 min-w-[260px]">
          <input
            type="text"
            placeholder="Motivo / notas de llamada (opcional)..."
            value={sessionNotes}
            onChange={(e) => onNotesChange(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-slate-800 focus:bg-white focus:outline-none transition"
          />
          <button
            type="submit"
            disabled={isStartingSession}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 text-xs font-bold uppercase tracking-wider text-white shadow-sm transition hover:bg-slate-800 active:scale-[0.99] disabled:opacity-60"
          >
            {isStartingSession ? (
              <>
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                <span>Iniciando Atención...</span>
              </>
            ) : (
              <>
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                </svg>
                <span>Iniciar Atención Telefónica</span>
              </>
            )}
          </button>
        </form>
      </div>

      {/* Grid of Contact & Fiscal Details */}
      <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 border-t border-slate-100 pt-6">
        <div className="space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Correo Electrónico</span>
          <p className="text-xs font-semibold text-slate-900 truncate">{customer.email}</p>
        </div>
        <div className="space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Teléfono</span>
          <p className="text-xs font-semibold text-slate-900">{customer.phone || 'No registrado'}</p>
        </div>
        <div className="space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">NIT Fiscal</span>
          <p className="text-xs font-semibold text-slate-900">{customer.nit || 'CF / No registrado'}</p>
        </div>
        <div className="space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">CUI / DPI</span>
          <p className="text-xs font-semibold text-slate-900">{customer.cui || 'No registrado'}</p>
        </div>
      </div>
    </div>
  );
}
