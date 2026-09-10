'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from './lib/auth-context';

export default function Home() {
  const { isAuthenticated, user, isLoading, getRedirectPathForRole } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading) {
      if (isAuthenticated && user) {
        const destination = getRedirectPathForRole(user.roles);
        router.replace(destination);
      } else {
        router.replace('/login');
      }
    }
  }, [isAuthenticated, user, isLoading, getRedirectPathForRole, router]);

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center space-y-4">
      <div className="h-10 w-10 animate-spin rounded-full border-4 border-slate-700 border-t-transparent" />
      <p className="text-sm font-medium text-slate-500">Cargando MegaStore...</p>
    </div>
  );
}
