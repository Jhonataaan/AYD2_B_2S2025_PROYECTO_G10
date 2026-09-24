'use client';

import React, { useMemo, useState } from 'react';
import { useSkuAvailability } from '../../../features/inventory';

interface LocationAvailabilitySlotProps {
  productId: string;
  selectedSkuId?: string;
  className?: string;
}

/**
 * SGO2-8: reemplaza el contenido estático del slot de extensión que dejó
 * SGO2-2 (`app/ui/location-availability-slot.tsx`) por disponibilidad real
 * por ubicación, de solo lectura. No reserva nada.
 */
export function LocationAvailabilitySlot({
  selectedSkuId,
  className = '',
}: LocationAvailabilitySlotProps) {
  const { availability, isLoading, isError } = useSkuAvailability(selectedSkuId);
  const [filter, setFilter] = useState('');

  const filteredBalances = useMemo(() => {
    if (!availability) return [];
    const term = filter.trim().toLowerCase();
    if (!term) return availability.balances;
    return availability.balances.filter(
      (balance) =>
        balance.location.id.toLowerCase().includes(term) ||
        balance.location.name.toLowerCase().includes(term),
    );
  }, [availability, filter]);

  if (!selectedSkuId) return null;

  return (
    <div
      data-testid="location-availability-slot"
      data-product-id={selectedSkuId}
      data-sku-id={selectedSkuId}
      className={`rounded-2xl border border-slate-200 bg-white p-4 shadow-sm ${className}`}
    >
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
          Disponibilidad por Ubicación
        </h3>
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold text-slate-600">
          32 tiendas + 2 CDs
        </span>
      </div>

      {isLoading ? (
        <div className="space-y-2">
          <div className="h-4 w-32 animate-pulse rounded bg-slate-100" />
          <div className="h-16 animate-pulse rounded-xl bg-slate-100" />
        </div>
      ) : isError || !availability ? (
        <p className="text-xs text-slate-400">
          No fue posible consultar la disponibilidad en este momento.
        </p>
      ) : (
        <>
          <div className="mb-3 flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2">
            <span className="text-xs font-semibold text-slate-600">
              Disponible en total
            </span>
            <span
              className={`text-sm font-black ${
                availability.totalAvailable > 0
                  ? 'text-emerald-700'
                  : 'text-rose-700'
              }`}
            >
              {availability.totalAvailable} unidades
            </span>
          </div>

          <input
            type="text"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder="Buscar tienda o centro (ej. STORE-07, DC-01)"
            className="mb-2 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs placeholder:text-slate-400 focus:border-slate-400 focus:outline-none"
          />

          <div className="max-h-40 space-y-1 overflow-y-auto pr-1 text-xs">
            {filteredBalances.length === 0 ? (
              <p className="py-3 text-center text-slate-400">
                Ninguna ubicación coincide con la búsqueda.
              </p>
            ) : (
              filteredBalances.map((balance) => (
                <div
                  key={balance.location.id}
                  className="flex items-center justify-between rounded-lg px-2 py-1.5 hover:bg-slate-50"
                >
                  <span className="text-slate-600">
                    {balance.location.name}
                    <span className="ml-1 text-slate-400">
                      ({balance.location.id})
                    </span>
                  </span>
                  <span
                    className={`font-bold ${
                      balance.available > 0 ? 'text-emerald-700' : 'text-slate-400'
                    }`}
                  >
                    {balance.available > 0
                      ? `${balance.available} disp.`
                      : 'Agotado'}
                  </span>
                </div>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
}
