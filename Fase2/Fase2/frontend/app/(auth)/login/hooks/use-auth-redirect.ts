'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { getRoleHomePath, useSession } from '../../../features/auth';

export function useAuthRedirect(): void {
  const { isAuthenticated, isLoading, user } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading && isAuthenticated && user) {
      router.replace(getRoleHomePath(user.roles));
    }
  }, [isAuthenticated, isLoading, router, user]);
}
