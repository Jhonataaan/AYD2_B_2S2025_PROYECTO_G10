'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLogout, useSession } from '../features/auth';
import { useCart } from '../lib/cart-context';

interface NavItem {
  href: string;
  label: string;
  description?: string;
  roles?: string[];
}

interface NavCategory {
  key: string;
  title: string;
  items: NavItem[];
}

const FLAT_NAVIGATION: NavItem[] = [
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

const CATEGORIZED_NAVIGATION: NavCategory[] = [
  {
    key: 'clientes',
    title: 'Clientes',
    items: [
      {
        href: '/products',
        label: 'Tienda',
        description: 'Catálogo general de productos',
        roles: ['CLIENT', 'CALL_CENTER', 'LOGISTICS', 'ADMIN'],
      },
      {
        href: '/orders',
        label: 'Mis pedidos',
        description: 'Historial y estado de compras',
        roles: ['CLIENT', 'CALL_CENTER', 'LOGISTICS', 'FINANCE', 'ADMIN'],
      },
      {
        href: '/account/notifications',
        label: 'Notificaciones',
        description: 'Alertas y avisos de cuenta',
        roles: ['CLIENT'],
      },
    ],
  },
  {
    key: 'soporte',
    title: 'Soporte',
    items: [
      {
        href: '/support/customers',
        label: 'Atención de clientes',
        description: 'Búsqueda y carritos asistidos',
        roles: ['CALL_CENTER', 'ADMIN'],
      },
      {
        href: '/support/orders',
        label: 'Órdenes (Soporte)',
        description: 'Consulta y seguimiento de órdenes',
        roles: ['CALL_CENTER', 'ADMIN'],
      },
      {
        href: '/support/incidents',
        label: 'Incidencias',
        description: 'Devoluciones y reclamos QA',
        roles: ['CALL_CENTER', 'ADMIN'],
      },
    ],
  },
  {
    key: 'logistica',
    title: 'Logística',
    items: [
      {
        href: '/operations/inventory',
        label: 'Inventario / Logística',
        description: 'Kardex y stock por sucursal',
        roles: ['INVENTORY', 'LOGISTICS', 'ADMIN'],
      },
      {
        href: '/operations/invoices',
        label: 'Facturación Electrónica',
        description: 'Emisión DTE e integración SAT',
        roles: ['FINANCE', 'ADMIN'],
      },
      {
        href: '/operations/erp/batches',
        label: 'Exportación ERP',
        description: 'Integración contable AS/400',
        roles: ['FINANCE', 'ADMIN'],
      },
    ],
  },
  {
    key: 'finanzas',
    title: 'Finanzas',
    items: [
      {
        href: '/finance/audit',
        label: 'Auditoría Financiera',
        description: 'Trazabilidad de cobros y pagos',
        roles: ['FINANCE', 'ADMIN'],
      },
      {
        href: '/finance/payment-reconciliation',
        label: 'Conciliación de Pagos',
        description: 'Reconciliaciones PayKlik',
        roles: ['FINANCE', 'ADMIN'],
      },
    ],
  },
  {
    key: 'administracion',
    title: 'Administración',
    items: [
      {
        href: '/admin/simulators',
        label: 'Control de Simuladores',
        description: 'Inyección de fallos y adaptadores QA',
        roles: ['ADMIN'],
      },
    ],
  },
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
  const [openCategory, setOpenCategory] = useState<string | null>(null);

  const isLoginPage = pathname === '/login';
  const isAdmin = user?.roles?.includes('ADMIN');

  // Filter flat navigation items for non-admin roles
  const allowedFlatNav = FLAT_NAVIGATION.filter((item) => {
    if (!item.roles || item.roles.length === 0) return true;
    if (!isAuthenticated || !user) return item.roles.includes('CLIENT');
    return user.roles.some((r) => item.roles?.includes(r));
  });

  // Filter navigation categories & items for ADMIN role
  const allowedCategories = CATEGORIZED_NAVIGATION.map((cat) => {
    const items = cat.items.filter((item) => {
      if (!item.roles || item.roles.length === 0) return true;
      if (!isAuthenticated || !user) return item.roles.includes('CLIENT');
      return user.roles.some((r) => item.roles?.includes(r));
    });
    return { ...cat, items };
  }).filter((cat) => cat.items.length > 0);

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
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur shadow-xs">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-6 px-4 py-3 sm:px-6">
          {/* Logo */}
          <div className="flex items-center gap-6 shrink-0">
            <Link
              href="/"
              className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-slate-900 hover:opacity-90 transition"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white shadow-sm">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z"
                  />
                </svg>
              </div>
              <span className="font-extrabold text-xl tracking-tight text-slate-900">
                MegaStore
              </span>
            </Link>
          </div>

          {/* Central Navigation Bar */}
          {!isLoginPage && (
            <nav aria-label="Navegación principal" className="hidden md:flex items-center gap-5">
              {isAdmin ? (
                // Categorized Dropdowns View (Only for ADMIN role)
                allowedCategories.map((cat) => {
                  const hasActiveLink = cat.items.some(
                    (item) => pathname === item.href || (item.href !== '/' && pathname.startsWith(item.href))
                  );

                  return (
                    <div
                      key={cat.key}
                      className="relative group"
                      onMouseEnter={() => setOpenCategory(cat.key)}
                      onMouseLeave={() => setOpenCategory(null)}
                    >
                      <button
                        type="button"
                        onClick={() => setOpenCategory(openCategory === cat.key ? null : cat.key)}
                        className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                          hasActiveLink
                            ? 'bg-slate-100 text-slate-950 font-bold'
                            : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                        }`}
                      >
                        <span>{cat.title}</span>
                        <svg
                          className={`h-3.5 w-3.5 text-slate-400 transition-transform duration-200 ${
                            openCategory === cat.key ? 'rotate-180 text-slate-700' : 'group-hover:rotate-180'
                          }`}
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                        >
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                        </svg>
                      </button>

                      {/* Floating Dropdown Card */}
                      <div
                        className={`absolute left-0 top-full pt-1.5 w-64 transition-all duration-150 z-50 ${
                          openCategory === cat.key ? 'block opacity-100 translate-y-0' : 'hidden group-hover:block'
                        }`}
                      >
                        <div className="rounded-2xl ring-1 ring-slate-200 bg-white p-2 shadow-xl">
                          <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                            Menú de {cat.title}
                          </div>
                          {cat.items.map((item) => {
                            const isActive =
                              pathname === item.href || (item.href !== '/' && pathname.startsWith(item.href));
                            return (
                              <Link
                                key={item.href}
                                href={item.href}
                                onClick={() => setOpenCategory(null)}
                                className={`flex flex-col rounded-xl px-3 py-2 text-xs transition ${
                                  isActive
                                    ? 'bg-slate-900 text-white font-semibold'
                                    : 'text-slate-800 hover:bg-slate-100/80'
                                }`}
                              >
                                <span className="font-bold">{item.label}</span>
                                {item.description && (
                                  <span
                                    className={`text-[10px] ${
                                      isActive ? 'text-slate-300' : 'text-slate-500 font-normal'
                                    }`}
                                  >
                                    {item.description}
                                  </span>
                                )}
                              </Link>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })
              ) : (
                // Flat Navigation View (for non-admin roles: CLIENT, CALL_CENTER, etc.)
                allowedFlatNav.map((item) => {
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
                })
              )}
            </nav>
          )}

          {/* Search Bar & User Actions */}
          <div className="flex items-center gap-3 shrink-0">
            {!isLoginPage && (
              <div className="relative hidden lg:block w-56">
                <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                    />
                  </svg>
                </span>
                <input
                  type="text"
                  placeholder="Buscar productos..."
                  className="w-full rounded-full ring-1 ring-slate-200 bg-slate-50 py-1.5 pl-9 pr-4 text-xs text-slate-800 placeholder:text-slate-400 focus:ring-slate-400 focus:bg-white focus:outline-none"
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
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.75}
                    d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z"
                  />
                </svg>
                {itemsCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-slate-900 px-1 text-[10px] font-extrabold text-white shadow-sm ring-2 ring-white animate-fade-in">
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
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white shadow-sm">
                    {getInitials(user.fullName)}
                  </div>
                  <div className="hidden sm:flex flex-col text-left">
                    <span className="text-xs font-bold text-slate-900 leading-tight">
                      {user.fullName}
                    </span>
                    <div className="flex items-center gap-1 mt-0.5">
                      {user.roles.map((r) => {
                        const style = ROLE_BADGES[r] || {
                          label: r,
                          color: 'bg-slate-100 text-slate-700',
                        };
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
                  className="rounded-lg ring-1 ring-slate-200 bg-white p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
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
                className="flex items-center gap-1.5 rounded-full bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800"
              >
                <span>Iniciar sesión</span>
              </Link>
            )}
          </div>
        </div>

        {/* Mobile Navigation Strip */}
        {!isLoginPage && (
          <div className="flex md:hidden overflow-x-auto ring-1 ring-slate-100 px-4 py-2 gap-2">
            {(isAdmin ? allowedCategories.flatMap((cat) => cat.items) : allowedFlatNav).map((item) => {
              const isActive =
                pathname === item.href || (item.href !== '/' && pathname.startsWith(item.href));
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                    isActive ? 'bg-slate-900 text-white font-semibold' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </div>
        )}
      </header>

      {/* Main Body Container */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}
