import Link from 'next/link';
import type { ReactNode } from 'react';

const navigation = [
  { href: '/products', label: 'Productos' },
  { href: '/cart', label: 'Carrito' },
  { href: '/orders', label: 'Órdenes' },
  { href: '/support', label: 'Atención' },
  { href: '/operations', label: 'Operaciones' },
  { href: '/finance', label: 'Finanzas' },
  { href: '/admin', label: 'Administración' },
];

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-4 lg:flex-row lg:items-center lg:justify-between">
          <Link href="/" className="text-xl font-black tracking-tight text-slate-950">
            SGO <span className="text-cyan-600">MegaStore</span>
          </Link>
          <nav aria-label="Navegación principal" className="flex gap-2 overflow-x-auto pb-1 lg:pb-0">
            {navigation.map((item) => (
              <Link key={item.href} href={item.href} className="whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-950">
                {item.label}
              </Link>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-8">{children}</main>
    </div>
  );
}
