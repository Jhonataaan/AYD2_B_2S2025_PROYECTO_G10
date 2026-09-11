import type { RegisterClientInput } from '../../../features/auth';

export type RegistrationFormResult =
  | { success: true; input: RegisterClientInput }
  | { success: false; message: string };

function optionalValue(form: FormData, name: string): string | undefined {
  const value = String(form.get(name) ?? '').trim();
  return value || undefined;
}

export function readRegistrationForm(form: FormData): RegistrationFormResult {
  const password = String(form.get('password') ?? '');
  const confirmation = String(form.get('passwordConfirmation') ?? '');

  if (password.length < 6 || password.length > 128) {
    return {
      success: false,
      message: 'La contraseña debe contener entre 6 y 128 caracteres.',
    };
  }

  if (password !== confirmation) {
    return { success: false, message: 'Las contraseñas no coinciden.' };
  }

  return {
    success: true,
    input: {
      fullName: String(form.get('fullName') ?? '').trim(),
      email: String(form.get('email') ?? '').trim(),
      password,
      nit: optionalValue(form, 'nit'),
      phone: optionalValue(form, 'phone'),
      address: optionalValue(form, 'address'),
    },
  };
}
