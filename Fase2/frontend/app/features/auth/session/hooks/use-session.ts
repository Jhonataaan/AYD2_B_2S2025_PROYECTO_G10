'use client';

import { useSessionStore } from '../model/session.store';

export function useSession() {
  const user = useSessionStore((state) => state.user);
  const accessToken = useSessionStore((state) => state.accessToken);
  const status = useSessionStore((state) => state.status);

  return {
    user,
    accessToken,
    status,
    isAuthenticated: status === 'authenticated',
    isLoading: status === 'checking',
  };
}
