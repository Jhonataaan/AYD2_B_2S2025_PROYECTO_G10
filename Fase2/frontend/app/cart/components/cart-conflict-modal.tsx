'use client';

import React from 'react';

interface CartConflictModalProps {
  message: string;
  onRefresh: () => void;
  onDismiss: () => void;
}

export function CartConflictModal({
  message,
  onRefresh,
  onDismiss,
}: CartConflictModalProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm animate-fade-in"
    >
      <div className="w-full max-w-md rounded-3xl bg-white p-6 sm:p-8 shadow-2xl border border-slate-200 space-y-5">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-600 shrink-0">
            <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
              />
            </svg>
          </div>
          <div>
            <h3 className="text-lg font-bold text-slate-900">
              Carrito modificado en otro canal
            </h3>
            <span className="rounded bg-amber-100 px-1.5 py-0.2 font-mono text-[10px] font-bold text-amber-800">
              409 CART_VERSION_CONFLICT
            </span>
          </div>
        </div>

        <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
          {message ||
            'El carrito fue modificado concurrentemente desde otro canal (ej. Atención Telefónica o Móvil). Para proteger tus cambios y evitar sobrescrituras accidentales, actualizaremos la vista con los datos más recientes del servidor.'}
        </p>

        <div className="flex items-center gap-3 pt-2">
          <button
            type="button"
            onClick={onRefresh}
            className="flex-1 rounded-xl bg-slate-900 py-3 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800 active:scale-95"
          >
            Actualizar y sincronizar carrito
          </button>

          <button
            type="button"
            onClick={onDismiss}
            className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
