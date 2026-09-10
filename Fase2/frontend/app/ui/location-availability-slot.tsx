'use client';

import React from 'react';

export interface LocationAvailabilitySlotProps {
  productId: string;
  selectedSkuId?: string;
  className?: string;
}

/**
 * Extension Slot for SGO2-8: Inventory and Location Availability.
 * Provides a stable UI boundary so team members implementing Step 3/5
 * (Inventory) can plug in their live store & warehouse stock checks
 * without modifying or breaking the product detail screen layout.
 */
export function LocationAvailabilitySlot({
  productId,
  selectedSkuId,
  className = '',
}: LocationAvailabilitySlotProps) {
  return (
    <div
      data-testid="location-availability-slot"
      data-product-id={productId}
      data-sku-id={selectedSkuId}
      className={`rounded-2xl border border-slate-200 bg-white p-4 shadow-sm ${className}`}
    >
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
          Disponibilidad y Entrega
        </h3>
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold text-slate-600">
          Omnicanal
        </span>
      </div>

      <div className="space-y-3 text-xs">
        {/* Delivery to Home preview */}
        <div className="flex items-start gap-3">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4" />
            </svg>
          </div>
          <div>
            <p className="font-semibold text-slate-800">Entrega a domicilio</p>
            <p className="text-emerald-700 font-medium">Disponible para envío inmediato</p>
          </div>
        </div>

        {/* Store Pickup preview */}
        <div className="flex items-start gap-3">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
            </svg>
          </div>
          <div>
            <p className="font-semibold text-slate-800">Recogida en Tienda MegaStore</p>
            <p className="text-slate-500">Lista en 2 horas en tiendas centrales</p>
          </div>
        </div>
      </div>
    </div>
  );
}
