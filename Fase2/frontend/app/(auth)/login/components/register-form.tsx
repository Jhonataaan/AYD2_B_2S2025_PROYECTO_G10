'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { getRoleHomePath, useRegister } from '../../../features/auth';
import { readRegistrationForm } from '../lib/registration-form';
import { AuthField } from './form/auth-field';
import { FormError } from './form/form-error';
import { ArrowRightIcon, LockIcon } from './form/auth-icons';
import { SubmitButton } from './form/submit-button';

export function RegisterForm({ onLogin }: { onLogin: () => void }) {
  const { register, registerError, isRegistering } = useRegister();
  const router = useRouter();
  const [validationError, setValidationError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setValidationError(null);
    const result = readRegistrationForm(new FormData(event.currentTarget));

    if (!result.success) {
      setValidationError(result.message);
      return;
    }

    try {
      const authentication = await register(result.input);
      router.replace(getRoleHomePath(authentication.user.roles));
    } catch {
      // The mutation exposes a safe message through registerError.
    }
  }

  const error = validationError ?? registerError;

  return (
    <>
      <FormError message={error} />

      <form onSubmit={handleSubmit} className="space-y-3">
        <AuthField id="fullName" name="fullName" label="Nombre completo *" required minLength={2} maxLength={200} autoComplete="name" placeholder="ej. Ana Morales" />

        <AuthField id="email" name="email" label="Correo electrónico *" type="email" required maxLength={254} autoComplete="email" placeholder="ej. ana.morales@email.com" />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <AuthField id="newPassword" name="password" label="Contraseña *" type="password" required minLength={6} maxLength={128} autoComplete="new-password" placeholder="Mínimo 6 caracteres" icon={<LockIcon />} />
          <AuthField id="passwordConfirmation" name="passwordConfirmation" label="Confirmar *" type="password" required minLength={6} maxLength={128} autoComplete="new-password" placeholder="Repetir contraseña" icon={<LockIcon />} />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <AuthField id="phone" name="phone" label="Teléfono (Opcional)" type="tel" maxLength={30} autoComplete="tel" placeholder="+502 5555-1234" />
          <AuthField id="nit" name="nit" label="NIT (Opcional)" maxLength={20} placeholder="CF o número" />
        </div>

        <AuthField id="address" name="address" label="Dirección de entrega (Opcional)" maxLength={500} autoComplete="street-address" placeholder="Zona, Ciudad o Municipio" />

        <SubmitButton disabled={isRegistering} icon={<ArrowRightIcon />}>
          {isRegistering ? 'Creando cuenta…' : 'Crear mi cuenta de cliente'}
        </SubmitButton>
      </form>

      <div className="mt-4 text-center">
        <button type="button" onClick={onLogin} className="text-xs font-semibold text-slate-600 underline hover:text-slate-900">
          ¿Ya tienes una cuenta? Inicia sesión aquí
        </button>
      </div>
    </>
  );
}
