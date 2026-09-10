'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../lib/auth-context';

interface RoleGuardProps {
  children: React.ReactNode;
  allowedRoles?: string[];
  fallbackUrl?: string;
}

export function RoleGuard({
  children,
  allowedRoles,
  fallbackUrl = '/forbidden',
}: RoleGuardProps) {
  const { user, isAuthenticated, isLoading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading) {
      if (!isAuthenticated) {
        router.push('/login');
      } else if (allowedRoles && allowedRoles.length > 0) {
        const hasPermission = user?.roles.some((r) => allowedRoles.includes(r));
        if (!hasPermission) {
          router.push(fallbackUrl);
        }
      }
    }
  }, [isLoading, isAuthenticated, user, allowedRoles, fallbackUrl, router]);

  if (isLoading) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-cyan-600 border-t-transparent"></div>
        <p className="text-sm font-medium text-slate-500">Verificando sesión y permisos...</p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return null;
  }

  if (allowedRoles && allowedRoles.length > 0) {
    const hasPermission = user?.roles.some((r) => allowedRoles.includes(r));
    if (!hasPermission) {
      return null;
    }
  }

  return <>{children}</>;
}
