'use client';

import React from 'react';
import Link from 'next/link';
import { useCart } from '../../lib/cart-context';

export default function CartAvailabilityPage() {
  const { cart } = useCart();

  return (
    <div className="mx-auto max-w-4xl space-y-8 pb-16 pt-2">
      {/* Breadcrumb */}
      <nav aria-label="Ruta de navegación" className="flex items-center gap-2 text-xs text-slate-500">
        <Link href="/products" className="hover:text-slate-900 transition">
          Tienda
        </Link>
        <span>/</span>
        <Link href="/cart" className="hover:text-slate-900 transition">
          Carrito
        </Link>
        <span>/</span>
        <span className="font-semibold text-slate-900">Comprobación de disponibilidad</span>
      </nav>

      {/* Header */}
      <div className="space-y-2">
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">
          Disponibilidad de Inventario
        </h1>
        <p className="text-sm text-slate-500">
          Paso 2 del proceso de compra: Validación de stock en centros de distribución y tiendas locales.
        </p>
      </div>

      {/* Main Reservation Card / Extension Slot */}
      <div className="rounded-3xl border border-slate-200/90 bg-white p-8 shadow-sm space-y-6">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
            <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
            </svg>
          </div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Verificación de Stock Omnicanal
            </h2>
            <p className="text-xs text-slate-500">
              Integración con el módulo de Inventario y Logística ([SGO2-8]).
            </p>
          </div>
        </div>

        {cart && cart.items.length > 0 ? (
          <div className="space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Ítems a comprobar ({cart.totalItems}):
            </p>
            <div className="divide-y divide-slate-100 rounded-2xl border border-slate-100 bg-slate-50/50 p-4">
              {cart.items.map((item) => (
                <div key={item.id} className="flex items-center justify-between py-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] text-slate-500">{item.skuCode}</span>
                    <span className="font-semibold text-slate-900">{item.productName}</span>
                    <span className="text-slate-400">× {item.quantity}</span>
                  </div>
                  <span className="font-bold text-slate-900">{item.subtotal.formatted}</span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-xs text-slate-500">No hay productos en el carrito actualmente.</p>
        )}

        <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-5 text-xs text-slate-600 space-y-1">
          <span className="font-bold text-slate-900">Estado de la ruta: </span>
          Pantalla puente reservada para la siguiente etapa de compra (Paso 4: Reserva de stock y checkout).
        </div>

        <div className="flex items-center gap-3 pt-2">
          <Link
            href="/cart"
            className="rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800"
          >
            ← Volver al carrito
          </Link>
          <Link
            href="/products"
            className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            Seguir explorando la tienda
          </Link>
        </div>
      </div>
    </div>
  );
}
