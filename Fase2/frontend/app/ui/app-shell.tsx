'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '../lib/auth-context';

interface NavItem {
  href: string;
  label: string;
  roles?: string[];
}

const ALL_NAVIGATION: NavItem[] = [
  { href: '/products', label: 'Productos', roles: ['CLIENT', 'CALL_CENTER', 'LOGISTICS', 'ADMIN'] },
  { href: '/cart', label: 'Carrito', roles: ['CLIENT', 'CALL_CENTER'] },
  { href: '/orders', label: 'Órdenes', roles: ['CLIENT', 'CALL_CENTER', 'LOGISTICS', 'FINANCE', 'ADMIN'] },
  { href: '/support/customers', label: 'Atención', roles: ['CALL_CENTER', 'ADMIN'] },
  { href: '/operations/inventory', label: 'Operaciones', roles: ['LOGISTICS', 'ADMIN'] },
  { href: '/finance/audit', label: 'Finanzas', roles: ['FINANCE', 'ADMIN'] },
  { href: '/admin/simulators', label: 'Administración', roles: ['ADMIN'] },
];

const ROLE_LABELS: Record<string, { label: string; color: string }> = {
  CLIENT: { label: 'Cliente', color: 'bg-blue-100 text-blue-800 ring-blue-200' },
  CALL_CENTER: { label: 'Atención', color: 'bg-purple-100 text-purple-800 ring-purple-200' },
  LOGISTICS: { label: 'Logística', color: 'bg-amber-100 text-amber-800 ring-amber-200' },
  FINANCE: { label: 'Finanzas', color: 'bg-emerald-100 text-emerald-800 ring-emerald-200' },
  ADMIN: { label: 'Admin', color: 'bg-rose-100 text-rose-800 ring-rose-200' },
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, isLoading, logout } = useAuth();
  const pathname = usePathname();

  // If on login page, display clean shell
  const isLoginPage = pathname === '/login';

  // Filter navigation links based on user roles
  const allowedNav = ALL_NAVIGATION.filter((item) => {
    if (!item.roles || item.roles.length === 0) return true;
    if (!isAuthenticated || !user) return item.roles.includes('CLIENT'); // public view defaults to client preview
    return user.roles.some((r) => item.roles?.includes(r));
  });

  const getInitials = (name: string) => {
    return name
      .split(' ')
      .map((n) => n[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-950">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center justify-between">
            <Link href="/" className="flex items-center gap-2 text-xl font-black tracking-tight text-slate-950">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white font-bold text-sm">
                MS
              </div>
              <span>
                MegaStore <span className="text-cyan-600 font-semibold text-sm uppercase tracking-wider">SGO</span>
              </span>
            </Link>

            {/* Mobile login / logout indicator */}
            <div className="flex sm:hidden">
              {isAuthenticated ? (
                <button
                  type="button"
                  onClick={logout}
                  className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700"
                >
                  Salir
                </button>
              ) : (
                <Link
                  href="/login"
                  className="rounded-lg bg-slate-900 px-3 py-1 text-xs font-semibold text-white"
                >
                  Entrar
                </Link>
              )}
            </div>
          </div>

          {!isLoginPage && (
            <nav
              aria-label="Navegación principal"
              className="flex gap-1.5 overflow-x-auto pb-1 sm:pb-0"
            >
              {allowedNav.map((item) => {
                const isActive = pathname === item.href || (item.href !== '/' && pathname.startsWith(item.href));
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      isActive
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950'
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          )}

          {/* User Profile / Status Bar */}
          <div className="hidden sm:flex sm:items-center sm:gap-3">
            {isLoading ? (
              <div className="h-8 w-24 animate-pulse rounded-lg bg-slate-200" />
            ) : isAuthenticated && user ? (
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-800 text-xs font-bold text-white shadow-sm">
                    {getInitials(user.fullName)}
                  </div>
                  <div className="flex flex-col text-left">
                    <span className="text-xs font-bold text-slate-900 leading-tight">
                      {user.fullName}
                    </span>
                    <div className="flex items-center gap-1.5 mt-0.5">
                      {user.roles.map((r) => {
                        const style = ROLE_LABELS[r] || {
                          label: r,
                          color: 'bg-slate-100 text-slate-700 ring-slate-200',
                        };
                        return (
                          <span
                            key={r}
                            className={`rounded px-1.5 py-0.2 text-[10px] font-semibold ring-1 ${style.color}`}
                          >
                            {style.label}
                          </span>
                        );
                      })}
                      <span className="rounded bg-slate-100 px-1 py-0.2 text-[9px] font-medium text-slate-500">
                        {user.channel}
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={logout}
                  title="Cerrar sesión"
                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
                >
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
                    />
                  </svg>
                </button>
              </div>
            ) : (
              <Link
                href="/login"
                className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800 active:scale-95"
              >
                <span>Iniciar sesión</span>
                <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
                </svg>
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6">{children}</main>
    </div>
  );
}
