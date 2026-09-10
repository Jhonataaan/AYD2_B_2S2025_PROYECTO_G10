'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '../lib/auth-context';

export default function ForbiddenPage() {
  const { user, getRedirectPathForRole, logout } = useAuth();
  const router = useRouter();

  const handleGoHome = () => {
    if (user?.roles) {
      router.push(getRedirectPathForRole(user.roles));
    } else {
      router.push('/login');
    }
  };

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-2xl flex-col items-center justify-center text-center">
      <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-rose-100 text-rose-600 ring-8 ring-rose-50">
        <svg className="h-10 w-10" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
          />
        </svg>
      </div>

      <h1 className="mt-6 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
        403 — Acceso Denegado
      </h1>

      <p className="mt-3 text-base text-slate-600">
        No tienes los permisos requeridos para acceder a esta sección del sistema SGO-Logic.
      </p>

      {user && (
        <div className="mt-6 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Sesión activa
          </div>
          <div className="mt-1 flex items-center justify-between">
            <div>
              <p className="text-sm font-bold text-slate-900">{user.fullName}</p>
              <p className="text-xs text-slate-500">{user.email}</p>
            </div>
            <div className="flex flex-wrap gap-1">
              {user.roles.map((r) => (
                <span
                  key={r}
                  className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700"
                >
                  {r}
                </span>
              ))}
            </div>
          </div>
          <div className="mt-2 border-t border-slate-100 pt-2 text-[11px] text-slate-400">
            Canal autenticado: <span className="font-semibold text-slate-600">{user.channel}</span>
          </div>
        </div>
      )}

      <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
        <button
          type="button"
          onClick={handleGoHome}
          className="rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800"
        >
          Ir a mi área autorizada
        </button>

        <button
          type="button"
          onClick={logout}
          className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
        >
          Cambiar de cuenta
        </button>
      </div>
    </div>
  );
}
