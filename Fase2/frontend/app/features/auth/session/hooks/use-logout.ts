'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { revokeSession } from '../api/session.api';
import { useSessionStore } from '../model/session.store';

export function useLogout() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const clearSession = useSessionStore((state) => state.clear);

  const mutation = useMutation({
    mutationFn: revokeSession,
    onSettled: () => {
      clearSession();
      queryClient.clear();
    },
  });

  return async (): Promise<void> => {
    try {
      await mutation.mutateAsync();
    } catch {
      // onSettled always removes the local session.
    } finally {
      router.replace('/login');
    }
  };
}
