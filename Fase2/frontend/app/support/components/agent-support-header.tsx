'use client';

import React from 'react';

interface AgentSupportHeaderProps {
  agentName: string;
  customerName: string;
  customerNit?: string;
  onCloseClick: () => void;
}

export function AgentSupportHeader({
  agentName,
  customerName,
  customerNit,
  onCloseClick,
}: AgentSupportHeaderProps) {
  return (
    <div className="sticky top-16 z-30 flex flex-col sm:flex-row items-center justify-between gap-3 rounded-2xl border border-slate-700 bg-slate-900 px-5 py-3.5 text-white shadow-lg backdrop-blur">
      <div className="flex items-center gap-3 text-xs sm:text-sm flex-wrap">
        <span className="flex items-center gap-2 font-bold text-slate-200">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
          <span>Agente:</span>
          <span className="text-white font-extrabold">{agentName}</span>
        </span>

        <span className="text-slate-600">|</span>

        <span className="font-semibold text-slate-300">
          <span>Cliente:</span>{' '}
          <span className="font-bold text-white">{customerName}</span>
          {customerNit && (
            <span className="text-slate-400 ml-1 font-mono text-xs">(NIT: {customerNit})</span>
          )}
        </span>

        <span className="text-slate-600">|</span>

        <span className="rounded-md bg-slate-800 px-2.5 py-0.5 text-[10px] font-bold text-slate-300 border border-slate-700 uppercase tracking-wider">
          Canal: CALL_CENTER
        </span>
      </div>

      <button
        type="button"
        onClick={onCloseClick}
        className="flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold uppercase tracking-wider text-white hover:bg-rose-700 transition shadow-sm shrink-0 active:scale-[0.99]"
      >
        <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
        </svg>
        <span>Cerrar Atención</span>
      </button>
    </div>
  );
}
