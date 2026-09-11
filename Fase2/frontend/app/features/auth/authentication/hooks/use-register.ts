'use client';

import { useMutation } from '@tanstack/react-query';
import { getApiErrorMessage } from '../../../../shared/http/api-error';
import { useSessionStore } from '../../session/model/session.store';
import { registerClient } from '../api/authentication.api';

export function useRegister() {
  const establishSession = useSessionStore((state) => state.establish);
  const mutation = useMutation({
    mutationFn: registerClient,
    onSuccess: establishSession,
  });

  return {
    register: mutation.mutateAsync,
    isRegistering: mutation.isPending,
    registerError: mutation.error
      ? getApiErrorMessage(mutation.error, 'No fue posible crear la cuenta.')
      : null,
  };
}
