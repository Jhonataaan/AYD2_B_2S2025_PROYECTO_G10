'use client';

import React from 'react';

interface CustomerSearchBarProps {
  searchTerm: string;
  onSearchChange: (value: string) => void;
  onSearchSubmit: (e: React.FormEvent) => void;
  onSelectSuggestion: (suggestion: string) => void;
}

export function CustomerSearchBar({
  searchTerm,
  onSearchChange,
  onSearchSubmit,
  onSelectSuggestion,
}: CustomerSearchBarProps) {
  const suggestions = ['Ana Morales', 'Carlos Rodríguez', '1234567-8', '202010001'];

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
      <form onSubmit={onSearchSubmit} className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <span className="absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400">
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </span>
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Buscar por nombre, correo, NIT, CUI, teléfono o carnet..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50/50 py-3 pl-10 pr-4 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-800 focus:bg-white focus:outline-none transition"
          />
        </div>
        <button
          type="submit"
          className="flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-6 py-3 text-xs font-bold uppercase tracking-wider text-white shadow-sm transition hover:bg-slate-800 active:scale-[0.99]"
        >
          <span>Buscar</span>
        </button>
      </form>

      {/* Suggested Quick Filter Pills */}
      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
        <span className="font-semibold text-slate-700">Filtros sugeridos:</span>
        {suggestions.map((sug) => (
          <button
            key={sug}
            type="button"
            onClick={() => onSelectSuggestion(sug)}
            className="rounded-lg bg-slate-100 px-2.5 py-1 text-slate-600 hover:bg-slate-200 hover:text-slate-900 transition"
          >
            {sug}
          </button>
        ))}
      </div>
    </div>
  );
}
