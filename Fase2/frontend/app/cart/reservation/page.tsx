'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCart } from '../../lib/cart-context';
import { useSession } from '../../features/auth';

const RESERVATION_TTL_SECONDS = 900; // 15 minutos

export default function CartReservationPage() {
  const router = useRouter();
  const { isAuthenticated, isLoading: authLoading } = useSession();
  const { cart, isLoading: isCartLoading } = useCart();

  const [timeLeft, setTimeLeft] = useState<number>(RESERVATION_TTL_SECONDS);
  const [reservationId, setReservationId] = useState<string>('');

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.push('/login?redirect=/cart/reservation');
    }
  }, [authLoading, isAuthenticated, router]);

  useEffect(() => {
    if (typeof window === 'undefined' || !cart) return;

    if (cart.items.length === 0) {
      sessionStorage.removeItem('checkout_reservation_expires_at');
      sessionStorage.removeItem('checkout_reservation_id');
      sessionStorage.removeItem('checkout_reservation_cart_signature');
      return;
    }

    // Identificador único de contenido del carrito (SKUs y cantidades)
    const currentCartSignature = cart.items
      .map((it) => `${it.skuCode}:${it.quantity}`)
      .sort()
      .join('|');

    const storedSignature = sessionStorage.getItem('checkout_reservation_cart_signature');
    const storedExpiresAt = sessionStorage.getItem('checkout_reservation_expires_at');
    const storedResId = sessionStorage.getItem('checkout_reservation_id');

    const now = Date.now();
    let expiresAt: number;

    // Si el contenido del carrito cambió, o no había reserva activa, o ya expiró:
    if (
      storedSignature !== currentCartSignature ||
      !storedExpiresAt ||
      Number(storedExpiresAt) <= now
    ) {
      expiresAt = now + RESERVATION_TTL_SECONDS * 1000;
      sessionStorage.setItem('checkout_reservation_expires_at', String(expiresAt));
      sessionStorage.setItem('checkout_reservation_cart_signature', currentCartSignature);

      const generatedId = `RES-${Math.random().toString(36).substring(2, 9).toUpperCase()}`;
      sessionStorage.setItem('checkout_reservation_id', generatedId);

      queueMicrotask(() => {
        setReservationId(generatedId);
        setTimeLeft(Math.max(0, Math.floor((expiresAt - now) / 1000)));
      });
    } else {
      expiresAt = Number(storedExpiresAt);
      queueMicrotask(() => {
        setReservationId(storedResId || '');
        setTimeLeft(Math.max(0, Math.floor((expiresAt - now) / 1000)));
      });
    }

    const interval = setInterval(() => {
      const remaining = Math.max(0, Math.floor((expiresAt - Date.now()) / 1000));
      setTimeLeft(remaining);
    }, 1000);

    return () => clearInterval(interval);
  }, [cart]);

  const formatTimer = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const isExpired = timeLeft <= 0;

  if (authLoading || isCartLoading) {
    return (
      <div className="mx-auto max-w-4xl space-y-6 py-8">
        <div className="h-6 w-48 animate-pulse rounded bg-slate-200" />
        <div className="h-64 rounded-3xl bg-slate-200 animate-pulse" />
      </div>
    );
  }

  if (!cart || cart.items.length === 0) {
    return (
      <div className="mx-auto max-w-4xl space-y-8 pb-16 pt-2">
        <div className="rounded-3xl border border-slate-200 bg-white p-12 text-center space-y-4 shadow-sm">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
            <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
            </svg>
          </div>
          <h2 className="text-xl font-bold text-slate-900">No hay artículos en tu carrito</h2>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Para iniciar una reserva de inventario, agrega productos disponibles desde el catálogo.
          </p>
          <Link
            href="/products"
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-slate-800 transition shadow-sm"
          >
            Explorar Catálogo
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-8 pb-16 pt-2">
      <nav aria-label="Ruta de navegación" className="flex items-center gap-2 text-xs text-slate-500">
        <Link href="/products" className="hover:text-slate-900 transition">
          Catálogo
        </Link>
        <span>/</span>
        <Link href="/cart" className="hover:text-slate-900 transition">
          Carrito
        </Link>
        <span>/</span>
        <Link href="/cart/availability" className="hover:text-slate-900 transition">
          Disponibilidad
        </Link>
        <span>/</span>
        <span className="font-semibold text-slate-900">Reserva de Inventario</span>
      </nav>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 rounded-full bg-blue-50 border border-blue-200 px-3 py-1 text-xs font-semibold text-blue-700">
            <span className="h-2 w-2 rounded-full bg-blue-500 animate-pulse" />
            <span>Reserva Activa de Inventario</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900">
            Inventario Bloqueado Temporalmente
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 max-w-xl">
            Tus productos han sido reservados contractualmente para que ningún otro cliente tome tu stock mientras completas la entrega y pago.
          </p>
        </div>

        {/* Temporizador */}
        <div className={`rounded-2xl border px-5 py-3 text-center shrink-0 shadow-sm ${
          isExpired
            ? 'bg-rose-50 border-rose-200 text-rose-800'
            : timeLeft < 180
            ? 'bg-amber-50 border-amber-200 text-amber-800'
            : 'bg-slate-900 text-white border-slate-800'
        }`}>
          <span className="text-[10px] uppercase font-bold tracking-wider opacity-80 block">
            {isExpired ? 'Reserva Expirada' : 'Tiempo Restante'}
          </span>
          <span className="text-2xl font-black font-mono tracking-tight">
            {formatTimer(timeLeft)}
          </span>
        </div>
      </div>

      {isExpired && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700 flex items-start gap-3">
          <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-rose-200 text-rose-800 font-bold mt-0.5">
            !
          </div>
          <div className="space-y-1">
            <p className="font-bold">El tiempo límite de tu reserva ha concluido</p>
            <p className="text-rose-600">
              Para garantizar que el stock siga disponible antes de realizar el checkout, por favor verifica nuevamente la disponibilidad.
            </p>
            <div className="pt-2">
              <Link
                href="/cart/availability"
                className="inline-flex items-center rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 transition"
              >
                Volver a Comprobar Disponibilidad
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Tarjeta de información de la reserva */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-6 sm:p-8 shadow-sm space-y-6">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="space-y-0.5">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Productos Reservados ({cart.items.length})
            </span>
            {reservationId && (
              <p className="text-[11px] font-mono text-slate-400">
                Identificador de reserva: {reservationId}
              </p>
            )}
          </div>
          <span className="text-xs font-semibold text-emerald-600 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
            Stock bloqueado
          </span>
        </div>

        <div className="divide-y divide-slate-100">
          {cart.items.map((item) => (
            <div key={item.id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-bold text-slate-900 text-sm">{item.productName}</span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-mono font-semibold text-slate-600">
                    SKU: {item.skuCode}
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  Cantidad: <span className="font-bold text-slate-800">{item.quantity} unidades</span> • Precio unitario: {item.unitPrice.formatted}
                </p>
              </div>

              <div className="text-right shrink-0">
                <span className="text-xs text-slate-400 block">Subtotal</span>
                <span className="font-bold text-slate-900 text-sm">{item.subtotal.formatted}</span>
              </div>
            </div>
          ))}
        </div>

        <div className="border-t border-slate-100 pt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-0.5">
            <span className="text-xs text-slate-400 font-medium">Total de la orden:</span>
            <p className="text-2xl font-black text-slate-900">{cart.total.formatted}</p>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/cart/availability"
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition shadow-sm"
            >
              Volver
            </Link>
            <Link
              href="/checkout"
              aria-disabled={isExpired}
              className={`rounded-xl px-6 py-2.5 text-xs font-bold uppercase tracking-wider text-white transition shadow-sm ${
                isExpired
                  ? 'pointer-events-none bg-slate-300'
                  : 'bg-slate-900 hover:bg-slate-800'
              }`}
            >
              Continuar compra
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
