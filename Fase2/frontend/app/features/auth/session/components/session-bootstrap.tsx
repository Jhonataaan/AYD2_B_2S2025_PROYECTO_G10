'use client';

import { useEffect, type ReactNode } from 'react';
import { renewSession } from '../api/session.api';
import { installSessionInterceptors } from '../infrastructure/session.interceptor';
import { useSessionStore } from '../model/session.store';

export function SessionBootstrap({ children }: { children: ReactNode }) {
  const status = useSessionStore((state) => state.status);
  const clearSession = useSessionStore((state) => state.clear);

  useEffect(() => {
    const removeInterceptors = installSessionInterceptors();
    void renewSession().catch(() => clearSession());
    return removeInterceptors;
  }, [clearSession]);

  if (status === 'checking') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div
          className="h-8 w-8 animate-spin rounded-full border-4 border-slate-600 border-t-transparent"
          aria-label="Verificando sesión"
        />
      </div>
    );
  }

  return children;
}
