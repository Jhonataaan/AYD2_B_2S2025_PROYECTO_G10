'use client';

import { useMutation } from '@tanstack/react-query';
import { getApiErrorMessage } from '../../../../shared/http/api-error';
import { useSessionStore } from '../../session/model/session.store';
import { authenticate } from '../api/authentication.api';

export function useLogin() {
  const establishSession = useSessionStore((state) => state.establish);
  const mutation = useMutation({
    mutationFn: authenticate,
    onSuccess: establishSession,
  });

  return {
    login: mutation.mutateAsync,
    isLoggingIn: mutation.isPending,
    loginError: mutation.error
      ? getApiErrorMessage(mutation.error, 'Credenciales incorrectas.')
      : null,
  };
}
