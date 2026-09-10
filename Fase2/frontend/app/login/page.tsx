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
    badgeColor: 'bg-slate-100 text-slate-800 border-slate-300',
  },
  {
    role: 'CALL_CENTER',
    label: 'Atención Telefónica',
    email: 'atencion@megastore.com',
    pass: 'MegaStore2026!',
    desc: 'Canal CALL_CENTER — Gestión de clientes y pedidos (/support/customers)',
    badgeColor: 'bg-purple-50 text-purple-800 border-purple-200',
  },
  {
    role: 'LOGISTICS',
    label: 'Inventario y Logística',
    email: 'logistica@megastore.com',
    pass: 'MegaStore2026!',
    desc: 'Canal INTERNAL — Control de stock y despachos (/operations/inventory)',
    badgeColor: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  {
    role: 'FINANCE',
    label: 'Finanzas y Auditoría',
    email: 'finanzas@megastore.com',
    pass: 'MegaStore2026!',
    desc: 'Canal INTERNAL — Auditoría y conciliación (/finance/audit)',
    badgeColor: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  {
    role: 'ADMIN',
    label: 'Administrador Técnico',
    email: 'admin@megastore.com',
    pass: 'MegaStore2026!',
    desc: 'Canal INTERNAL — Control de simuladores y sistema (/admin/simulators)',
    badgeColor: 'bg-rose-50 text-rose-800 border-rose-200',
  },
];

function LoginForm() {
  const { login, register, isAuthenticated, user, getRedirectPathForRole } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  const [activeTab, setActiveTab] = useState<'login' | 'register'>('login');

  // Login State
  const [usernameOrEmail, setUsernameOrEmail] = useState('');
  const [password, setPassword] = useState('');

  // Register State (Strictly for CLIENT role)
  const [regFullName, setRegFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regNit, setRegNit] = useState('');
  const [regAddress, setRegAddress] = useState('');

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showTestAccounts, setShowTestAccounts] = useState(false);

  const isExpired = searchParams.get('expired') === 'true';

  useEffect(() => {
    if (isAuthenticated && user) {
      const destination = getRedirectPathForRole(user.roles);
      router.push(destination);
    }
  }, [isAuthenticated, user, getRedirectPathForRole, router]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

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

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!regFullName.trim() || !regEmail.trim() || !regPassword) {
      setErrorMessage('Por favor completa todos los campos requeridos (*).');
      return;
    }

    if (regPassword.length < 8) {
      setErrorMessage('La contraseña debe tener al menos 8 caracteres.');
      return;
    }

    if (regPassword !== regConfirmPassword) {
      setErrorMessage('Las contraseñas no coinciden.');
      return;
    }

    setIsSubmitting(true);
    try {
      const newUser = await register({
        fullName: regFullName.trim(),
        email: regEmail.trim(),
        password: regPassword,
        phone: regPhone.trim() || undefined,
        nit: regNit.trim() || 'CF',
        address: regAddress.trim() || undefined,
      });

      setSuccessMessage('¡Cuenta creada con éxito! Redirigiendo a la tienda...');
      const destination = getRedirectPathForRole(newUser.roles);
      router.push(destination);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Error al crear la cuenta de cliente');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSelectTestAccount = (acc: (typeof TEST_ACCOUNTS)[0]) => {
    setActiveTab('login');
    setUsernameOrEmail(acc.email);
    setPassword(acc.pass);
    setErrorMessage(null);
  };

  return (
    <div className="mx-auto flex min-h-[calc(100vh-140px)] max-w-6xl items-center justify-center py-8">
      <div className="grid w-full grid-cols-1 items-center gap-12 lg:grid-cols-12">
        {/* Left Hero Column - Exact Mockup Style */}
        <div className="space-y-6 lg:col-span-7">
          <div className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-3.5 py-1.5 text-xs font-semibold uppercase tracking-wider text-slate-700">
            <svg className="h-4 w-4 text-slate-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z" />
            </svg>
            COMPRA OMNICANAL
          </div>

          <h1 className="text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl lg:leading-[1.15]">
            Tu compra continúa <br className="hidden sm:inline" />
            donde la dejaste
          </h1>

          <p className="max-w-xl text-base sm:text-lg text-slate-600 leading-relaxed">
            Identifícate para recuperar tu carrito, direcciones y preferencias desde cualquier canal de MegaStore.
          </p>

          <div className="space-y-4 pt-2">
            <div className="flex items-start gap-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-slate-700 shadow-sm">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                </svg>
              </div>
              <div className="pt-0.5">
                <p className="text-sm font-semibold text-slate-800">Carrito sincronizado entre web, móvil y tienda</p>
                <p className="text-xs text-slate-500 mt-0.5">Mantiene tu estado de compra compartido sin perder tus productos.</p>
              </div>
            </div>

            <div className="flex items-start gap-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-slate-700 shadow-sm">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              </div>
              <div className="pt-0.5">
                <p className="text-sm font-semibold text-slate-800">Direcciones y opciones de entrega guardadas</p>
                <p className="text-xs text-slate-500 mt-0.5">Opciones de despacho rápido y centros de distribución integrados.</p>
              </div>
            </div>

            <div className="flex items-start gap-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-slate-700 shadow-sm">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                </svg>
              </div>
              <div className="pt-0.5">
                <p className="text-sm font-semibold text-slate-800">Seguimiento centralizado de tus pedidos</p>
                <p className="text-xs text-slate-500 mt-0.5">Visibilidad en tiempo real de tus órdenes y facturación electrónica SAT.</p>
              </div>
            </div>
          </div>
        </div>

        {/* Right Form Card */}
        <div className="lg:col-span-5">
          <div className="rounded-3xl border border-slate-200 bg-white p-7 sm:p-9 shadow-xl shadow-slate-200/50">
            {/* Tabs for Login vs Register */}
            <div className="mb-6 flex rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('login');
                  setErrorMessage(null);
                  setSuccessMessage(null);
                }}
                className={`flex-1 rounded-lg py-2 text-xs font-bold transition ${
                  activeTab === 'login'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                Inicia sesión
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('register');
                  setErrorMessage(null);
                  setSuccessMessage(null);
                }}
                className={`flex-1 rounded-lg py-2 text-xs font-bold transition ${
                  activeTab === 'register'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                Crear cuenta
              </button>
            </div>

            {/* Expired Session Alert */}
            {isExpired && (
              <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-800">
                Tu sesión ha expirado por inactividad. Por favor ingresa nuevamente.
              </div>
            )}

            {/* Error Message */}
            {errorMessage && (
              <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-800">
                {errorMessage}
              </div>
            )}

            {/* Success Message */}
            {successMessage && (
              <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-800">
                {successMessage}
              </div>
            )}

            {activeTab === 'login' ? (
              /* TAB 1: LOGIN */
              <div>
                <div className="mb-5">
                  <h2 className="text-2xl font-bold tracking-tight text-slate-900">Inicia sesión</h2>
                  <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                    Ingresa con tu correo o número de carnet institucional.
                  </p>
                </div>

                <form onSubmit={handleLoginSubmit} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Correo electrónico o carnet
                    </label>
                    <div className="relative mt-1.5">
                      <span className="absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400">
                        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M16 12a4 4 0 10-8 0 4 4 0 008 0zm0 0v1.5a2.5 2.5 0 005 0V12a9 9 0 10-9 9m4.5-1.206a8.959 8.959 0 01-4.5 1.207" />
                        </svg>
                      </span>
                      <input
                        type="text"
                        required
                        value={usernameOrEmail}
                        onChange={(e) => setUsernameOrEmail(e.target.value)}
                        placeholder="ej. ana.morales@email.com o cliente@megastore.com"
                        className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-800 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-500/10"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Contraseña
                    </label>
                    <div className="relative mt-1.5">
                      <span className="absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400">
                        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                        </svg>
                      </span>
                      <input
                        type="password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••••••"
                        className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-800 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-500/10"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-[#475569] py-3 text-sm font-semibold text-white transition hover:bg-[#334155] active:scale-[0.98] disabled:opacity-60 shadow-sm"
                  >
                    {isSubmitting ? (
                      <>
                        <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                        <span>Validando acceso...</span>
                      </>
                    ) : (
                      <>
                        <span>Iniciar sesión</span>
                        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                        </svg>
                      </>
                    )}
                  </button>
                </form>

                <div className="relative my-5">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-slate-200" />
                  </div>
                  <div className="relative flex justify-center text-xs">
                    <span className="bg-white px-2 text-slate-400 font-medium">o</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveTab('register')}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  <span>¿No tienes cuenta? Regístrate como cliente</span>
                </button>

                {/* Quick Test Accounts for Grading/Testing */}
                <div className="mt-5 border-t border-slate-100 pt-4">
                  <button
                    type="button"
                    onClick={() => setShowTestAccounts(!showTestAccounts)}
                    className="flex w-full items-center justify-between text-xs font-semibold text-slate-600 hover:text-slate-900"
                  >
                    <span>Cuentas de prueba sembradas (5 roles)</span>
                    <span className="text-[10px] text-slate-400">{showTestAccounts ? '▲ Ocultar' : '▼ Mostrar'}</span>
                  </button>

                  {showTestAccounts && (
                    <div className="mt-3 space-y-2 rounded-2xl bg-slate-50 p-3">
                      <p className="text-[11px] text-slate-500 leading-tight">
                        Haz clic en un rol para rellenar las credenciales automáticamente:
                      </p>
                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        {TEST_ACCOUNTS.map((acc) => (
                          <button
                            key={acc.role}
                            type="button"
                            onClick={() => handleSelectTestAccount(acc)}
                            className={`flex flex-col items-start rounded-lg border p-2 text-left transition hover:shadow-sm ${acc.badgeColor}`}
                          >
                            <span className="text-xs font-bold leading-tight">{acc.label}</span>
                            <span className="text-[10px] opacity-80">{acc.email}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              /* TAB 2: CLIENT REGISTRATION (STRICTLY CLIENT ROLE) */
              <div>
                <div className="mb-4">
                  <h2 className="text-2xl font-bold tracking-tight text-slate-900">Registro de Cliente</h2>
                  <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                    Crea tu cuenta de cliente para comprar en línea en MegaStore.
                  </p>
                </div>

                <div className="mb-4 rounded-xl bg-slate-50 border border-slate-200 p-3 text-[11px] text-slate-600 leading-relaxed">
                  <span className="font-semibold text-slate-800">Aviso: </span>
                  El auto-registro público es exclusivo para el rol <strong>Cliente (Canal WEB)</strong>. Los roles de personal interno (Atención, Logística, Finanzas y Admin) son creados únicamente por el administrador.
                </div>

                <form onSubmit={handleRegisterSubmit} className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Nombre completo *
                    </label>
                    <input
                      type="text"
                      required
                      value={regFullName}
                      onChange={(e) => setRegFullName(e.target.value)}
                      placeholder="ej. Ana Morales"
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white py-2 px-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-500/10"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Correo electrónico *
                    </label>
                    <input
                      type="email"
                      required
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="ej. ana.morales@email.com"
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white py-2 px-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-500/10"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">
                        Contraseña *
                      </label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="Mínimo 8 caracteres"
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white py-2 px-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-500/10"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">
                        Confirmar *
                      </label>
                      <input
                        type="password"
                        required
                        value={regConfirmPassword}
                        onChange={(e) => setRegConfirmPassword(e.target.value)}
                        placeholder="Repetir contraseña"
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white py-2 px-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-500/10"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">
                        Teléfono (Opcional)
                      </label>
                      <input
                        type="tel"
                        value={regPhone}
                        onChange={(e) => setRegPhone(e.target.value)}
                        placeholder="+502 5555-1234"
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white py-2 px-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-500/10"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">
                        NIT (Opcional)
                      </label>
                      <input
                        type="text"
                        value={regNit}
                        onChange={(e) => setRegNit(e.target.value)}
                        placeholder="CF o número"
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white py-2 px-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-500/10"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Dirección de entrega (Opcional)
                    </label>
                    <input
                      type="text"
                      value={regAddress}
                      onChange={(e) => setRegAddress(e.target.value)}
                      placeholder="Zona, Ciudad o Municipio"
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white py-2 px-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-500/10"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-[#475569] py-3 text-sm font-semibold text-white transition hover:bg-[#334155] active:scale-[0.98] disabled:opacity-60 shadow-sm"
                  >
                    {isSubmitting ? (
                      <>
                        <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                        <span>Creando cuenta de cliente...</span>
                      </>
                    ) : (
                      <>
                        <span>Crear mi cuenta de cliente</span>
                        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                        </svg>
                      </>
                    )}
                  </button>
                </form>

                <div className="mt-4 text-center">
                  <button
                    type="button"
                    onClick={() => setActiveTab('login')}
                    className="text-xs font-semibold text-slate-600 hover:text-slate-900 underline"
                  >
                    ¿Ya tienes una cuenta? Inicia sesión aquí
                  </button>
                </div>
              </div>
            )}

            {/* Bottom Security Guarantee */}
            <div className="mt-6 flex items-center justify-center gap-2 text-center text-xs text-slate-500">
              <svg className="h-4 w-4 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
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
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-slate-700 border-t-transparent" />
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
