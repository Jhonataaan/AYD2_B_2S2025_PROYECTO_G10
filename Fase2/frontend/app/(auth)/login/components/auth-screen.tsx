'use client';

import { useState } from 'react';
import { useAuthRedirect } from '../hooks/use-auth-redirect';
import { AuthHero } from './auth-hero';
import { LoginForm } from './login-form';
import { RegisterForm } from './register-form';

type AuthMode = 'login' | 'register';

export function AuthScreen() {
  const [mode, setMode] = useState<AuthMode>('login');
  useAuthRedirect();

  return (
    <main className="mx-auto grid min-h-[calc(100vh-110px)] max-w-[1440px] grid-cols-1 items-center gap-14 px-6 py-10 lg:grid-cols-12 lg:gap-20 lg:px-10">
      <AuthHero />

      <section className="lg:col-span-5" aria-label="Acceso a MegaStore">
        <div className="rounded-3xl border border-slate-200 bg-white p-7 shadow-xl shadow-slate-200/50 sm:p-9">
          <div className="mb-6 flex rounded-xl bg-slate-100 p-1">
            <button type="button" onClick={() => setMode('login')} className={`flex-1 rounded-lg py-2 text-xs font-bold transition ${mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-900'}`}>
              Inicia sesión
            </button>
            <button type="button" onClick={() => setMode('register')} className={`flex-1 rounded-lg py-2 text-xs font-bold transition ${mode === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-900'}`}>
              Crear cuenta
            </button>
          </div>

          <header className="mb-5">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">
              {mode === 'login' ? 'Inicia sesión' : 'Registro de Cliente'}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              {mode === 'login'
                ? 'Ingresa con tu correo o número de carnet institucional.'
                : 'Crea tu cuenta de cliente para comprar en línea en MegaStore.'}
            </p>
          </header>

          {mode === 'login' ? (
            <LoginForm onRegister={() => setMode('register')} />
          ) : (
            <RegisterForm onLogin={() => setMode('login')} />
          )}

          <div className="mt-6 flex items-center justify-center gap-2 text-center text-xs text-slate-500">
            <svg className="h-4 w-4 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path d="M7 10V7a5 5 0 0110 0v3m-11 0h12v10H6z" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
            </svg>
            Tus datos permanecen protegidos y cifrados.
          </div>
        </div>
      </section>
    </main>
  );
}
