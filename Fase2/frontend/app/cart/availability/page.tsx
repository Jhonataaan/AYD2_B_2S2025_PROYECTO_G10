'use client';

import Link from 'next/link';
import React from 'react';
import { useSkuAvailabilityBatch } from '../../features/inventory';
import { useCart } from '../../lib/cart-context';
import type { CartItem } from '../../lib/cart-context';

export default function CartAvailabilityPage() {
  const { cart, isLoading: isCartLoading } = useCart();

  if (isCartLoading) {
    return (
      <div className="mx-auto max-w-4xl space-y-6 py-8">
        <div className="h-6 w-48 animate-pulse rounded bg-slate-200" />
        <div className="h-64 rounded-3xl bg-slate-200 animate-pulse" />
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
        <span className="font-semibold text-slate-900">Comprobación de Disponibilidad</span>
      </nav>

      <div className="space-y-2">
        <div className="inline-flex items-center gap-2 rounded-full bg-slate-100 border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-700">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          <span>Etapa de Consulta de Inventario</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900">
          Disponibilidad de Inventario en Tiempo Real
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 max-w-2xl leading-relaxed">
          Consulta en vivo contra el módulo de inventario (32 tiendas y 2 centros de distribución).
        </p>
      </div>

      <div className="rounded-3xl border border-slate-200/80 bg-white p-6 sm:p-8 shadow-sm space-y-6">
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 flex items-start gap-3">
          <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-200 text-slate-700 font-bold mt-0.5">
            i
          </div>
          <div className="space-y-1">
            <p className="font-bold text-slate-900">Aviso de Stock Informativo</p>
            <p className="text-slate-500 leading-relaxed">
              La cantidad mostrada refleja la disponibilidad actual en centros de distribución y tiendas, y no constituye una reserva bloqueada. La reserva formal de inventario ocurre en el siguiente paso.
            </p>
          </div>
        </div>

        {!cart || cart.items.length === 0 ? (
          <div className="py-12 text-center space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
              <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
              </svg>
            </div>
            <h3 className="text-base font-bold text-slate-900">Tu carrito está vacío</h3>
            <p className="text-xs text-slate-500">
              Agrega productos desde el catálogo para consultar su disponibilidad de entrega.
            </p>
            <Link
              href="/products"
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-slate-800 transition shadow-sm"
            >
              Explorar Catálogo
            </Link>
          </div>
        ) : (
          <CartAvailabilityBody cartItems={cart.items} totalFormatted={cart.total.formatted} />
        )}
      </div>
    </div>
  );
}

function CartAvailabilityBody({
  cartItems,
  totalFormatted,
}: {
  cartItems: CartItem[];
  totalFormatted: string;
}) {
  const availabilityBySku = useSkuAvailabilityBatch(
    cartItems.map((item) => item.skuId),
  );

  const results = cartItems.map((item, index) => {
    const entry = availabilityBySku[index];
    if (!entry || entry.isLoading || !entry.availability) {
      return {
        item,
        isLoading: true,
        isAvailable: undefined as boolean | undefined,
        totalAvailable: 0,
        coveringLocations: 0,
      };
    }

    const coveringLocations = entry.availability.balances.filter(
      (balance) => balance.available >= item.quantity,
    ).length;

    return {
      item,
      isLoading: false,
      isAvailable: entry.availability.totalAvailable >= item.quantity,
      totalAvailable: entry.availability.totalAvailable,
      coveringLocations,
    };
  });

  const isChecking = results.some((r) => r.isLoading);
  const allAvailable = results.every((r) => r.isAvailable !== false);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
          Productos a Validar ({cartItems.length})
        </span>
        {isChecking && (
          <div className="flex items-center gap-1.5 text-xs text-slate-500 font-medium">
            <div className="h-3 w-3 animate-spin rounded-full border-2 border-slate-700 border-t-transparent" />
            <span>Consultando inventario...</span>
          </div>
        )}
      </div>

      <div className="divide-y divide-slate-100">
        {results.map(({ item, isLoading, isAvailable, totalAvailable, coveringLocations }) => (
          <div key={item.id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-slate-900 text-sm">{item.productName}</span>
                <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-mono font-semibold text-slate-600">
                  SKU: {item.skuCode}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Cantidad solicitada: <span className="font-bold text-slate-800">{item.quantity} unidades</span> • Precio unitario: {item.unitPrice.formatted}
              </p>
              {!isLoading && (
                <p className="text-[11px] text-slate-400">
                  {coveringLocations} de 34 ubicaciones pueden cubrir esta cantidad
                </p>
              )}
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {isLoading ? (
                <span className="rounded-lg bg-slate-100 px-3 py-1 text-xs text-slate-500">
                  Verificando...
                </span>
              ) : isAvailable ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-bold text-emerald-800">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  <span>{totalAvailable} disponibles</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 border border-rose-200 px-3 py-1 text-xs font-bold text-rose-800">
                  <span className="h-2 w-2 rounded-full bg-rose-500" />
                  <span>No disponible</span>
                </span>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="border-t border-slate-100 pt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-0.5">
          <span className="text-xs text-slate-400 font-medium">Total de compra estimado:</span>
          <p className="text-2xl font-black text-slate-900">{totalFormatted}</p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/cart"
            className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition shadow-sm"
          >
            ← Volver al Carrito
          </Link>
          <Link
            href="/cart/reservation"
            aria-disabled={!allAvailable || isChecking}
            className={`rounded-xl px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white transition shadow-sm ${
              !allAvailable || isChecking
                ? 'pointer-events-none bg-slate-300'
                : 'bg-slate-900 hover:bg-slate-800'
            }`}
          >
            Continuar y Reservar
          </Link>
        </div>
      </div>
    </div>
  );
}
