'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLogout, useSession } from '../features/auth';
import { useCart } from '../lib/cart-context';

interface NavItem {
  href: string;
  label: string;
  roles?: string[];
}

const ALL_NAVIGATION: NavItem[] = [
  { href: '/products', label: 'Tienda', roles: ['CLIENT', 'CALL_CENTER', 'LOGISTICS', 'ADMIN'] },
  { href: '/orders', label: 'Mis pedidos', roles: ['CLIENT', 'CALL_CENTER', 'LOGISTICS', 'FINANCE', 'ADMIN'] },
  { href: '/account/notifications', label: 'Notificaciones', roles: ['CLIENT'] },
  { href: '/support/customers', label: 'Atención de clientes', roles: ['CALL_CENTER', 'ADMIN'] },
  { href: '/support/orders', label: 'Órdenes (Soporte)', roles: ['CALL_CENTER', 'ADMIN'] },
  { href: '/support/incidents', label: 'Incidencias', roles: ['CALL_CENTER', 'ADMIN'] },
  { href: '/operations/inventory', label: 'Inventario / Logística', roles: ['INVENTORY', 'LOGISTICS', 'ADMIN'] },
  { href: '/operations/invoices', label: 'Facturación Electrónica', roles: ['FINANCE', 'ADMIN'] },
  { href: '/operations/erp/batches', label: 'Exportación ERP', roles: ['FINANCE', 'ADMIN'] },
  { href: '/finance/audit', label: 'Finanzas / Auditoría', roles: ['FINANCE', 'ADMIN'] },
  { href: '/finance/payment-reconciliation', label: 'Finanzas / Conciliación', roles: ['FINANCE', 'ADMIN'] },
  { href: '/admin/simulators', label: 'Administración', roles: ['ADMIN'] },
];

const ROLE_BADGES: Record<string, { label: string; color: string }> = {
  CLIENT: { label: 'Cliente', color: 'bg-slate-100 text-slate-800' },
  CALL_CENTER: { label: 'Atención', color: 'bg-purple-100 text-purple-800' },
  INVENTORY: { label: 'Inventario', color: 'bg-cyan-100 text-cyan-800' },
  LOGISTICS: { label: 'Logística', color: 'bg-amber-100 text-amber-800' },
  FINANCE: { label: 'Finanzas', color: 'bg-emerald-100 text-emerald-800' },
  ADMIN: { label: 'Admin', color: 'bg-rose-100 text-rose-800' },
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, isLoading } = useSession();
  const logout = useLogout();
  const { itemsCount } = useCart();
  const pathname = usePathname();

  const isLoginPage = pathname === '/login';

  // Filter navigation links based on user roles
  const allowedNav = ALL_NAVIGATION.filter((item) => {
    if (!item.roles || item.roles.length === 0) return true;
    if (!isAuthenticated || !user) return item.roles.includes('CLIENT');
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
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900 font-sans">
      {/* Top Navigation Bar - Exact Mockup Style */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          {/* Logo & Main Nav */}
          <div className="flex items-center gap-8">
            <Link href="/" className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-slate-900 hover:opacity-90 transition">
              {/* Shopping bag icon */}
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-800 text-white shadow-sm">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
                </svg>
              </div>
              <span className="font-extrabold text-xl tracking-tight text-slate-900">MegaStore</span>
            </Link>

            {!isLoginPage && (
              <nav aria-label="Navegación principal" className="hidden md:flex items-center gap-6">
                {allowedNav.map((item) => {
                  const isActive = pathname === item.href || (item.href !== '/' && pathname.startsWith(item.href));
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`text-sm font-medium transition ${
                        isActive
                          ? 'text-slate-950 font-bold'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {item.label}
                    </Link>
                  );
                })}
              </nav>
            )}
          </div>

          {/* Search Bar & User Actions */}
          <div className="flex items-center gap-3">
            {!isLoginPage && (
              <div className="relative hidden lg:block w-64">
                <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                </span>
                <input
                  type="text"
                  placeholder="Buscar productos"
                  className="w-full rounded-full border border-slate-200 bg-slate-50 py-1.5 pl-9 pr-4 text-xs text-slate-800 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none"
                />
              </div>
            )}

            {/* Shopping Cart Button with Live Counter Badge */}
            {!isLoginPage && (
              <Link
                href="/cart"
                aria-label="Ver carrito de compras"
                className="relative flex items-center justify-center rounded-full p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition"
              >
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
                </svg>
                {itemsCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#334155] px-1 text-[10px] font-extrabold text-white shadow-sm ring-2 ring-white animate-fade-in">
                    {itemsCount > 99 ? '99+' : itemsCount}
                  </span>
                )}
              </Link>
            )}

            {/* User Profile / Login */}
            {isLoading ? (
              <div className="h-8 w-24 animate-pulse rounded-full bg-slate-200" />
            ) : isAuthenticated && user ? (
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2">
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-800 text-xs font-bold text-white shadow-sm">
                    {getInitials(user.fullName)}
                  </div>
                  <div className="hidden sm:flex flex-col text-left">
                    <span className="text-xs font-bold text-slate-900 leading-tight">
                      {user.fullName}
                    </span>
                    <div className="flex items-center gap-1 mt-0.5">
                      {user.roles.map((r) => {
                        const style = ROLE_BADGES[r] || { label: r, color: 'bg-slate-100 text-slate-700' };
                        return (
                          <span
                            key={r}
                            className={`rounded px-1.5 py-0.2 text-[9px] font-semibold ${style.color}`}
                          >
                            {style.label}
                          </span>
                        );
                      })}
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
                className="flex items-center gap-1.5 rounded-full bg-slate-800 px-4 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-900"
              >
                <span>Iniciar sesión</span>
              </Link>
            )}
          </div>
        </div>

        {/* Mobile Navigation Row */}
        {!isLoginPage && (
          <div className="flex md:hidden overflow-x-auto border-t border-slate-100 px-4 py-2 gap-2">
            {allowedNav.map((item) => {
              const isActive = pathname === item.href || (item.href !== '/' && pathname.startsWith(item.href));
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                    isActive ? 'bg-slate-800 text-white font-semibold' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>
        )}
      </header>

      {/* Main Body */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}
