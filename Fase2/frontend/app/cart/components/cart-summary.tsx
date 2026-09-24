'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { Cart } from '../../lib/cart-context';

interface CartSummaryProps {
  cart: Cart;
  onClearCart: () => Promise<boolean>;
  isUpdating: boolean;
}

export function CartSummary({
  cart,
  onClearCart,
  isUpdating,
}: CartSummaryProps) {
  const router = useRouter();

  const handleCheckoutAvailability = () => {
    router.push('/cart/availability');
  };

  return (
    <div className="rounded-3xl border border-slate-200/90 bg-white p-6 sm:p-8 shadow-sm space-y-6">
      <h2 className="text-xl font-bold tracking-tight text-slate-900">Resumen</h2>

      <div className="space-y-3 text-xs">
        <div className="flex items-center justify-between text-slate-600">
          <span>Subtotal ({cart.totalItems} {cart.totalItems === 1 ? 'producto' : 'productos'})</span>
          <span className="font-bold text-slate-900">{cart.subtotal.formatted}</span>
        </div>

        <div className="flex items-center justify-between text-slate-600">
          <span>Envío</span>
          <span className="text-slate-400 font-medium">Se calcula después</span>
        </div>

        <div className="border-t border-slate-100 pt-3 flex items-center justify-between text-sm">
          <span className="font-bold text-slate-900">Total estimado</span>
          <span className="text-xl font-extrabold text-slate-900">
            {cart.total.formatted}
          </span>
        </div>
      </div>

      {/* Main Action: Consultar disponibilidad */}
      <div className="space-y-3 pt-2">
        <button
          type="button"
          disabled={isUpdating || cart.items.length === 0}
          onClick={handleCheckoutAvailability}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#475569] py-3.5 text-xs font-bold uppercase tracking-wider text-white shadow-sm transition hover:bg-[#334155] active:scale-[0.99] disabled:opacity-50"
        >
          <span>Consultar disponibilidad</span>
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
          </svg>
        </button>

        {/* Security badge */}
        <div className="flex items-center justify-center gap-1.5 text-center text-xs text-slate-500 font-medium">
          <svg className="h-4 w-4 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
          </svg>
          <span>Compra protegida por MegaStore</span>
        </div>
      </div>

      {/* Secondary Actions */}
      <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-xs">
        <Link
          href="/products"
          className="font-semibold text-slate-600 hover:text-slate-900 transition flex items-center gap-1"
        >
          <span>← Seguir comprando</span>
        </Link>

        <button
          type="button"
          disabled={isUpdating}
          onClick={onClearCart}
          className="font-semibold text-rose-600 hover:text-rose-800 transition disabled:opacity-40"
        >
          Vaciar carrito
        </button>
      </div>
    </div>
  );
}
