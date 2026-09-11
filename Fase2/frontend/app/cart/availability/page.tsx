'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useCart } from '../../lib/cart-context';

interface ItemAvailability {
  skuCode: string;
  inStock: boolean;
  availableQuantity: number;
  warehouseLocation: string;
  statusText: string;
}

export default function CartAvailabilityPage() {
  const { cart, isLoading: isCartLoading } = useCart();
  const [isChecking, setIsChecking] = useState(true);
  const [availabilityMap, setAvailabilityMap] = useState<Record<string, ItemAvailability>>({});

  useEffect(() => {
    // Simulate read-only contract availability query for items
    if (!cart || cart.items.length === 0) {
      setIsChecking(false);
      return;
    }

    setIsChecking(true);
    const timer = setTimeout(() => {
      const map: Record<string, ItemAvailability> = {};
      cart.items.forEach((item, index) => {
        // High stock informative mock from warehouse contract
        const available = 15 + index * 10;
        map[item.skuCode] = {
          skuCode: item.skuCode,
          inStock: true,
          availableQuantity: available,
          warehouseLocation: 'Centro Logístico Central (Zona 12, Ciudad de Guatemala)',
          statusText: 'Stock confirmado para despacho',
        };
      });
      setAvailabilityMap(map);
      setIsChecking(false);
    }, 400);

    return () => clearTimeout(timer);
  }, [cart]);

  if (isCartLoading) {
    return (
      <div className="mx-auto max-w-4xl space-y-6 py-8">
        <div className="h-6 w-48 animate-pulse rounded bg-slate-200" />
        <div className="h-64 rounded-3xl bg-slate-200 animate-pulse" />
      </div>
    );
  }

  const allAvailable =
    cart &&
    cart.items.length > 0 &&
    cart.items.every((item) => availabilityMap[item.skuCode]?.inStock !== false);

  return (
    <div className="mx-auto max-w-4xl space-y-8 pb-16 pt-2">
      {/* Breadcrumb */}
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

      {/* Header */}
      <div className="space-y-2">
        <div className="inline-flex items-center gap-2 rounded-full bg-slate-100 border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-700">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          <span>Etapa de Consulta de Inventario</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900">
          Disponibilidad de Inventario en Tiempo Real
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 max-w-2xl leading-relaxed">
          Comprobación de solo lectura basada en el catálogo y contratos de inventario omnicanal.
        </p>
      </div>

      {/* Main Content Card */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-6 sm:p-8 shadow-sm space-y-6">
        {/* Informative Disclaimer Banner */}
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 flex items-start gap-3">
          <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-200 text-slate-700 font-bold mt-0.5">
            i
          </div>
          <div className="space-y-1">
            <p className="font-bold text-slate-900">Aviso de Stock Informativo</p>
            <p className="text-slate-500 leading-relaxed">
              La cantidad mostrada refleja la disponibilidad actual en centros de distribución y no constituye una reserva bloqueada. La reserva de inventario se efectuará formalmente al proceder con la confirmación de la orden.
            </p>
          </div>
        </div>

        {/* Items List */}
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
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Productos a Validar ({cart.totalItems})
              </span>
              {isChecking && (
                <div className="flex items-center gap-1.5 text-xs text-slate-500 font-medium">
                  <div className="h-3 w-3 animate-spin rounded-full border-2 border-slate-700 border-t-transparent" />
                  <span>Consultando inventario...</span>
                </div>
              )}
            </div>

            <div className="divide-y divide-slate-100">
              {cart.items.map((item) => {
                const avail = availabilityMap[item.skuCode];
                return (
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
                      {avail && (
                        <p className="text-[11px] text-slate-400">
                          {avail.warehouseLocation}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      {isChecking ? (
                        <span className="rounded-lg bg-slate-100 px-3 py-1 text-xs text-slate-500">
                          Verificando...
                        </span>
                      ) : avail?.inStock ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-bold text-emerald-800">
                          <span className="h-2 w-2 rounded-full bg-emerald-500" />
                          <span>{avail.availableQuantity} disponibles</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 border border-rose-200 px-3 py-1 text-xs font-bold text-rose-800">
                          <span className="h-2 w-2 rounded-full bg-rose-500" />
                          <span>Agotado</span>
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Total Summary Footer */}
            <div className="border-t border-slate-100 pt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-0.5">
                <span className="text-xs text-slate-400 font-medium">Total de compra estimado:</span>
                <p className="text-2xl font-black text-slate-900">{cart.total.formatted}</p>
              </div>

              <div className="flex items-center gap-3">
                <Link
                  href="/cart"
                  className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition shadow-sm"
                >
                  ← Volver al Carrito
                </Link>
                <Link
                  href="/products"
                  className="rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-slate-800 transition shadow-sm"
                >
                  Continuar Comprando
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
