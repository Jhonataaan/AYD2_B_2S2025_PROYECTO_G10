'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import type { FormEvent } from 'react';
import { getRoleHomePath, useLogin } from '../../../features/auth';
import { AuthField } from './form/auth-field';
import { FormError } from './form/form-error';
import { IdentifierIcon, LockIcon, ShieldCheckIcon } from './form/auth-icons';
import { SubmitButton } from './form/submit-button';

export function LoginForm({ onRegister }: { onRegister: () => void }) {
  const { login, loginError, isLoggingIn } = useLogin();
  const router = useRouter();
  const searchParams = useSearchParams();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);

    try {
      const authentication = await login({
        identifier: String(form.get('identifier') ?? '').trim(),
        password: String(form.get('password') ?? ''),
      });
      router.replace(getRoleHomePath(authentication.user.roles));
    } catch {
      // The mutation exposes a safe message through loginError.
    }
  }

  return (
    <>
      {searchParams.get('expired') === 'true' && (
        <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-medium text-amber-800">
          Tu sesión expiró. Ingresa nuevamente para continuar.
        </p>
      )}

      <FormError message={loginError} />

      <form onSubmit={handleSubmit} className="space-y-4">
        <AuthField
          id="identifier"
          name="identifier"
          label="Correo electrónico o carnet"
          type="text"
          autoComplete="username"
          required
          maxLength={254}
          placeholder="ej. ana.morales@email.com o cliente@megastore.com"
          icon={<IdentifierIcon />}
        />

        <AuthField
          id="password"
          name="password"
          label="Contraseña"
          type="password"
          autoComplete="current-password"
          required
          minLength={6}
          maxLength={128}
          placeholder="••••••••••••"
          icon={<LockIcon />}
        />

        <SubmitButton disabled={isLoggingIn} icon={<ShieldCheckIcon />}>
          {isLoggingIn ? 'Validando acceso…' : 'Iniciar sesión'}
        </SubmitButton>
      </form>

      <div className="relative my-5">
        <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-slate-200" /></div>
        <div className="relative flex justify-center text-xs"><span className="bg-white px-3 text-slate-400">o</span></div>
      </div>

      <button type="button" onClick={onRegister} className="w-full rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50">
        ¿No tienes cuenta? Regístrate como cliente
      </button>
    </>
  );
}
