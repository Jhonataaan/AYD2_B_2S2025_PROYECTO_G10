'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useRouter } from 'next/navigation';

export interface UserSummary {
  id: string;
  email: string;
  fullName: string;
  roles: string[];
  channel: 'WEB' | 'CALL_CENTER' | 'INTERNAL' | 'POS' | 'MOBILE';
  customerId?: string;
  identifier?: string;
}

export interface RegisterDto {
  fullName: string;
  email: string;
  password: string;
  nit?: string;
  cui?: string;
  phone?: string;
  address?: string;
}

interface AuthContextType {
  user: UserSummary | null;
  accessToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (usernameOrEmail: string, password: string) => Promise<UserSummary>;
  register: (dto: RegisterDto) => Promise<UserSummary>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<boolean>;
  getRedirectPathForRole: (roles: string[]) => string;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const STORAGE_KEYS = {
  ACCESS_TOKEN: 'sgo_access_token',
  REFRESH_TOKEN: 'sgo_refresh_token',
  USER: 'sgo_user',
};

export function getRoleHomePath(roles: string[]): string {
  if (roles.includes('ADMIN')) return '/admin/simulators';
  if (roles.includes('FINANCE')) return '/finance/audit';
  if (roles.includes('LOGISTICS')) return '/operations/inventory';
  if (roles.includes('CALL_CENTER')) return '/support/customers';
  return '/products'; // Default for CLIENT
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserSummary | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();

  // Initialize session from storage
  useEffect(() => {
    async function initSession() {
      try {
        const storedToken = localStorage.getItem(STORAGE_KEYS.ACCESS_TOKEN);
        const storedUser = localStorage.getItem(STORAGE_KEYS.USER);
        const storedRefreshToken = localStorage.getItem(STORAGE_KEYS.REFRESH_TOKEN);

        if (storedToken && storedUser) {
          setAccessToken(storedToken);
          setUser(JSON.parse(storedUser));
        } else if (storedRefreshToken) {
          // Attempt silent refresh
          await refreshSessionInternal(storedRefreshToken);
        }
      } catch (err) {
        console.error('Error restoring session:', err);
        clearSession();
      } finally {
        setIsLoading(false);
      }
    }

    initSession();
  }, []);

  const clearSession = useCallback(() => {
    setUser(null);
    setAccessToken(null);
    localStorage.removeItem(STORAGE_KEYS.ACCESS_TOKEN);
    localStorage.removeItem(STORAGE_KEYS.REFRESH_TOKEN);
    localStorage.removeItem(STORAGE_KEYS.USER);
  }, []);

  const refreshSessionInternal = async (refreshTokenParam?: string): Promise<boolean> => {
    const rfToken = refreshTokenParam ?? localStorage.getItem(STORAGE_KEYS.REFRESH_TOKEN);
    if (!rfToken) {
      clearSession();
      return false;
    }

    try {
      const response = await fetch('/api/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: rfToken }),
      });

      if (!response.ok) {
        clearSession();
        return false;
      }

      const data = await response.json();
      setAccessToken(data.accessToken);
      setUser(data.user);
      localStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, data.accessToken);
      localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(data.user));
      if (data.refreshToken) {
        localStorage.setItem(STORAGE_KEYS.REFRESH_TOKEN, data.refreshToken);
      }
      return true;
    } catch {
      clearSession();
      return false;
    }
  };

  const refreshSession = useCallback(async () => {
    return refreshSessionInternal();
  }, [clearSession]);

  const login = useCallback(
    async (usernameOrEmail: string, password: string): Promise<UserSummary> => {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ usernameOrEmail, password }),
      });

      if (!response.ok) {
        let errorDetail = 'Credenciales incorrectas';
        try {
          const errJson = await response.json();
          errorDetail = errJson.detail || errJson.message || errorDetail;
        } catch {
          // ignore
        }
        throw new Error(errorDetail);
      }

      const data = await response.json();
      setAccessToken(data.accessToken);
      setUser(data.user);
      localStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, data.accessToken);
      localStorage.setItem(STORAGE_KEYS.REFRESH_TOKEN, data.refreshToken);
      localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(data.user));

      return data.user;
    },
    [],
  );

  const register = useCallback(
    async (dto: RegisterDto): Promise<UserSummary> => {
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dto),
      });

      if (!response.ok) {
        let errorDetail = 'Error al registrar cliente';
        try {
          const errJson = await response.json();
          errorDetail = errJson.detail || errJson.message || errorDetail;
        } catch {
          // ignore
        }
        throw new Error(errorDetail);
      }

      const data = await response.json();
      setAccessToken(data.accessToken);
      setUser(data.user);
      localStorage.setItem(STORAGE_KEYS.ACCESS_TOKEN, data.accessToken);
      localStorage.setItem(STORAGE_KEYS.REFRESH_TOKEN, data.refreshToken);
      localStorage.setItem(STORAGE_KEYS.USER, JSON.stringify(data.user));

      return data.user;
    },
    [],
  );

  const logout = useCallback(async () => {
    const rfToken = localStorage.getItem(STORAGE_KEYS.REFRESH_TOKEN);
    try {
      if (rfToken) {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken: rfToken }),
        });
      }
    } catch {
      // ignore network errors on logout
    } finally {
      clearSession();
      router.push('/login');
    }
  }, [clearSession, router]);

  const value = useMemo<AuthContextType>(
    () => ({
      user,
      accessToken,
      isAuthenticated: !!user && !!accessToken,
      isLoading,
      login,
      register,
      logout,
      refreshSession,
      getRedirectPathForRole: (roles) => getRoleHomePath(roles),
    }),
    [user, accessToken, isLoading, login, register, logout, refreshSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
