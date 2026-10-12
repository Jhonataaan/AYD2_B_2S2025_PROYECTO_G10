import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Geist, Geist_Mono } from 'next/font/google';
import { SessionBootstrap } from './features/auth';
import { NotificationRealtime } from './features/notifications/components/notification-realtime';
import { CartProvider } from './lib/cart-context';
import { QueryProvider } from './shared/query/query-provider';
import { AppShell } from './ui/app-shell';
import './globals.css';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'SGO MegaStore | Sistema de Gestión de Órdenes',
  description: 'Sistema de Gestión de Órdenes y Logística Omnicanal',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="es"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-slate-50 text-slate-950">
        <QueryProvider>
          <SessionBootstrap>
            <NotificationRealtime />
            <CartProvider>
              <AppShell>{children}</AppShell>
            </CartProvider>
          </SessionBootstrap>
        </QueryProvider>
      </body>
    </html>
  );
}
