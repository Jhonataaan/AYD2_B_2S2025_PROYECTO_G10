'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '../lib/auth-context';

const TEST_ACCOUNTS = [
  {
    role: 'CLIENT',
    label: 'Cliente (Ana Morales)',
    email: 'cliente@megastore.com',
    pass: 'MegaStore2026!',
    desc: 'Canal WEB — Acceso a catálogo y compras (/products)',
    color: 'border-blue-200 bg-blue-50 text-blue-800',
  },
  {
    role: 'CALL_CENTER',
    label: 'Atención Telefónica',
    email: 'atencion@megastore.com',
    pass: 'MegaStore2026!',
    desc: 'Canal CALL_CENTER — Gestión de clientes y pedidos (/support/customers)',
    color: 'border-purple-200 bg-purple-50 text-purple-800',
  },
  {
    role: 'LOGISTICS',
    label: 'Inventario y Logística',
    email: 'logistica@megastore.com',
    pass: 'MegaStore2026!',
    desc: 'Canal INTERNAL — Control de stock y despachos (/operations/inventory)',
    color: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  {
    role: 'FINANCE',
    label: 'Finanzas y Auditoría',
    email: 'finanzas@megastore.com',
    pass: 'MegaStore2026!',
    desc: 'Canal INTERNAL — Auditoría y conciliación (/finance/audit)',
    color: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  },
  {
    role: 'ADMIN',
    label: 'Administrador Técnico',
    email: 'admin@megastore.com',
    pass: 'MegaStore2026!',
    desc: 'Canal INTERNAL — Control de simuladores y sistema (/admin/simulators)',
    color: 'border-rose-200 bg-rose-50 text-rose-800',
  },
];

function LoginForm() {
  const { login, isAuthenticated, user, getRedirectPathForRole } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  const [usernameOrEmail, setUsernameOrEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showTestAccounts, setShowTestAccounts] = useState(true);

  const isExpired = searchParams.get('expired') === 'true';

  useEffect(() => {
    if (isAuthenticated && user) {
      const destination = getRedirectPathForRole(user.roles);
      router.push(destination);
    }
  }, [isAuthenticated, user, getRedirectPathForRole, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!usernameOrEmail.trim() || !password) {
      setErrorMessage('Por favor ingresa tu correo/carnet y contraseña.');
      return;
    }

    setIsSubmitting(true);
    try {
      const loggedUser = await login(usernameOrEmail, password);
      const destination = getRedirectPathForRole(loggedUser.roles);
      router.push(destination);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Error al iniciar sesión');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSelectTestAccount = (acc: (typeof TEST_ACCOUNTS)[0]) => {
    setUsernameOrEmail(acc.email);
    setPassword(acc.pass);
    setErrorMessage(null);
  };

  return (
    <div className="mx-auto flex min-h-[calc(100vh-140px)] max-w-6xl items-center justify-center py-6">
      <div className="grid w-full grid-cols-1 items-center gap-12 lg:grid-cols-12">
        {/* Left Hero Column */}
        <div className="space-y-6 lg:col-span-7">
          <div className="inline-flex items-center gap-2 rounded-full bg-cyan-50 px-3.5 py-1.5 text-xs font-semibold uppercase tracking-wider text-cyan-700 ring-1 ring-cyan-200">
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
            COMPRA OMNICANAL
          </div>

          <h1 className="text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
            Tu compra continúa <br className="hidden sm:inline" />
            <span className="text-cyan-600">donde la dejaste</span>
          </h1>

          <p className="text-lg text-slate-600">
            Identifícate para recuperar tu carrito, direcciones y preferencias desde cualquier canal de MegaStore.
          </p>

          <div className="space-y-4 pt-4">
            <div className="flex items-start gap-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                </svg>
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">Carrito sincronizado</h2>
                <p className="text-sm text-slate-500">Mantiene tu estado de compra compartido entre web, móvil y tienda.</p>
              </div>
            </div>

            <div className="flex items-start gap-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">Direcciones y entrega guardadas</h2>
                <p className="text-sm text-slate-500">Opciones de despacho rápido y centros de distribución integrados.</p>
              </div>
            </div>

            <div className="flex items-start gap-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                </svg>
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">Seguimiento centralizado</h2>
                <p className="text-sm text-slate-500">Visibilidad en tiempo real de tus pedidos y facturación electrónica.</p>
              </div>
            </div>
          </div>
        </div>

        {/* Right Form Card */}
        <div className="lg:col-span-5">
          <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-xl shadow-slate-200/50">
            <div className="mb-6">
              <h2 className="text-2xl font-bold tracking-tight text-slate-900">Inicia sesión</h2>
              <p className="mt-1 text-sm text-slate-500">
                Ingresa con tu correo o carnet institucional de MegaStore.
              </p>
            </div>

            {isExpired && (
              <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-800">
                Tu sesión ha expirado por inactividad. Por favor ingresa nuevamente.
              </div>
            )}

            {errorMessage && (
              <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-800">
                {errorMessage}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700">
                  Correo electrónico o carnet
                </label>
                <div className="relative mt-1.5">
                  <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">
                    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M16 12a4 4 0 10-8 0 4 4 0 008 0zm0 0v1.5a2.5 2.5 0 005 0V12a9 9 0 10-9 9m4.5-1.206a8.959 8.959 0 01-4.5 1.207" />
                    </svg>
                  </span>
                  <input
                    type="text"
                    required
                    value={usernameOrEmail}
                    onChange={(e) => setUsernameOrEmail(e.target.value)}
                    placeholder="ej. cliente@megastore.com o 202010001"
                    className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-cyan-600 focus:outline-none focus:ring-2 focus:ring-cyan-600/20"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700">
                  Contraseña
                </label>
                <div className="relative mt-1.5">
                  <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">
                    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                    </svg>
                  </span>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-cyan-600 focus:outline-none focus:ring-2 focus:ring-cyan-600/20"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-slate-800 py-3 text-sm font-semibold text-white transition hover:bg-slate-900 active:scale-[0.98] disabled:opacity-60"
              >
                {isSubmitting ? (
                  <>
                    <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                    Iniciando sesión...
                  </>
                ) : (
                  <>
                    <span>Iniciar sesión</span>
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                    </svg>
                  </>
                )}
              </button>
            </form>

            <div className="mt-6 flex items-center gap-2">
              <div className="h-px flex-1 bg-slate-200" />
              <button
                type="button"
                onClick={() => setShowTestAccounts(!showTestAccounts)}
                className="text-xs font-semibold text-cyan-700 hover:underline"
              >
                {showTestAccounts ? 'Ocultar cuentas de prueba' : 'Ver cuentas de prueba (5 roles)'}
              </button>
              <div className="h-px flex-1 bg-slate-200" />
            </div>

            {showTestAccounts && (
              <div className="mt-4 space-y-2 rounded-2xl bg-slate-50 p-3">
                <p className="text-[11px] font-semibold text-slate-500">
                  Selecciona una cuenta para rellenar credenciales automáticamente:
                </p>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {TEST_ACCOUNTS.map((acc) => (
                    <button
                      key={acc.role}
                      type="button"
                      onClick={() => handleSelectTestAccount(acc)}
                      className={`flex flex-col items-start rounded-lg border p-2 text-left transition hover:shadow-sm ${acc.color}`}
                    >
                      <span className="text-xs font-bold">{acc.label}</span>
                      <span className="text-[10px] opacity-75">{acc.email}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-6 flex items-center justify-center gap-2 text-center text-xs text-slate-500">
              <svg className="h-4 w-4 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
              </svg>
              <span>Tus datos permanecen protegidos y cifrados.</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[50vh] items-center justify-center">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-cyan-600 border-t-transparent" />
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
