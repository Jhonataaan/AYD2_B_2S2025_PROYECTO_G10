'use client';

import { useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { useSession } from '../session/hooks/use-session';
import type { Role } from './roles';

interface RoleGuardProps {
  children: ReactNode;
  allowedRoles?: readonly Role[];
  fallbackUrl?: string;
}

export function RoleGuard({
  children,
  allowedRoles,
  fallbackUrl = '/forbidden',
}: RoleGuardProps) {
  const { user, isAuthenticated, isLoading } = useSession();
  const router = useRouter();
  const hasPermission =
    !allowedRoles?.length ||
    Boolean(user?.roles.some((role) => allowedRoles.includes(role)));

  useEffect(() => {
    if (isLoading) return;
    if (!isAuthenticated) {
      router.replace('/login');
    } else if (!hasPermission) {
      router.replace(fallbackUrl);
    }
  }, [fallbackUrl, hasPermission, isAuthenticated, isLoading, router]);

  if (isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div
          className="h-8 w-8 animate-spin rounded-full border-4 border-slate-600 border-t-transparent"
          aria-label="Verificando permisos"
        />
      </div>
    );
  }

  return isAuthenticated && hasPermission ? children : null;
}
