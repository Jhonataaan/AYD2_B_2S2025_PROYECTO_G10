'use client';

import Link from 'next/link';
import React, { useState } from 'react';
import { RoleGuard } from '../../features/auth';
import { useInventoryBalances } from '../../features/inventory';
import type { LocationType } from '../../features/inventory';

const PAGE_SIZE = 15;

export default function OperationsInventoryPage() {
  return (
    <RoleGuard allowedRoles={['INVENTORY', 'LOGISTICS', 'ADMIN']}>
      <InventoryBalancesPanel />
    </RoleGuard>
  );
}

function InventoryBalancesPanel() {
  const [q, setQ] = useState('');
  const [locationType, setLocationType] = useState<LocationType | ''>('');
  const [locationId, setLocationId] = useState('');
  const [page, setPage] = useState(1);

  const { balances, meta, isLoading, isFetching, isError, error } =
    useInventoryBalances({
      q: q || undefined,
      locationType: locationType || undefined,
      locationId: locationId || undefined,
      page,
      limit: PAGE_SIZE,
    });

  function resetToFirstPage() {
    setPage(1);
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-amber-700">
              Operaciones & Logística
            </span>
            <h1 className="mt-1 text-2xl font-black text-slate-900">
              Inventario Centralizado y Despacho
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-slate-600">
              Físico, reservado y disponible por SKU y ubicación, en las 32
              tiendas y 2 centros de distribución.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/operations/inventory/reservations"
              className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-slate-700 shadow-sm transition hover:bg-slate-50"
            >
              Ver reservas
            </Link>
            <Link
              href="/operations/inventory/pos-deliveries"
              className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-slate-700 shadow-sm transition hover:bg-slate-50"
            >
              Entregas POS
            </Link>
            <Link
              href="/operations/inventory/movements/new"
              className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-white shadow-sm transition hover:bg-slate-800"
            >
              + Registrar movimiento
            </Link>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <input
            type="text"
            value={q}
            onChange={(event) => {
              setQ(event.target.value);
              resetToFirstPage();
            }}
            placeholder="Buscar por SKU o producto"
            className="rounded-lg border border-slate-200 px-3 py-2 text-xs focus:border-slate-400 focus:outline-none sm:col-span-2"
          />
          <select
            value={locationType}
            onChange={(event) => {
              setLocationType(event.target.value as LocationType | '');
              resetToFirstPage();
            }}
            className="rounded-lg border border-slate-200 px-3 py-2 text-xs"
          >
            <option value="">Todas las ubicaciones</option>
            <option value="STORE">Solo tiendas</option>
            <option value="DC">Solo centros de distribución</option>
          </select>
          <input
            type="text"
            value={locationId}
            onChange={(event) => {
              setLocationId(event.target.value);
              resetToFirstPage();
            }}
            placeholder="ID exacto (ej. STORE-07, DC-01)"
            className="rounded-lg border border-slate-200 px-3 py-2 text-xs focus:border-slate-400 focus:outline-none"
          />
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        {isLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={index} className="h-10 animate-pulse rounded-lg bg-slate-100" />
            ))}
          </div>
        ) : isError ? (
          <p className="py-8 text-center text-xs font-semibold text-rose-600">
            {error}
          </p>
        ) : balances.length === 0 ? (
          <p className="py-12 text-center text-xs text-slate-400">
            Ningún balance coincide con los filtros aplicados.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-500">
                  <th className="pb-2 pr-4 font-semibold">Producto / SKU</th>
                  <th className="pb-2 pr-4 font-semibold">Ubicación</th>
                  <th className="pb-2 pr-4 text-right font-semibold">Físico</th>
                  <th className="pb-2 pr-4 text-right font-semibold">Reservado</th>
                  <th className="pb-2 pr-4 text-right font-semibold">Disponible</th>
                  <th className="pb-2 font-semibold">Actualizado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {balances.map((row) => (
                  <tr key={`${row.skuId}-${row.location.id}`}>
                    <td className="py-2 pr-4">
                      <Link
                        href={`/operations/inventory/${encodeURIComponent(row.skuCode)}`}
                        className="font-semibold text-slate-900 hover:underline"
                      >
                        {row.product.name}
                      </Link>
                      <div className="font-mono text-[10px] text-slate-400">
                        {row.skuCode}
                      </div>
                    </td>
                    <td className="py-2 pr-4">
                      {row.location.name}{' '}
                      <span className="text-slate-400">({row.location.id})</span>
                    </td>
                    <td className="py-2 pr-4 text-right">{row.physical}</td>
                    <td className="py-2 pr-4 text-right">{row.reserved}</td>
                    <td
                      className={`py-2 pr-4 text-right font-bold ${
                        row.available > 0 ? 'text-emerald-700' : 'text-rose-600'
                      }`}
                    >
                      {row.available}
                    </td>
                    <td className="py-2 text-slate-500">
                      {new Date(row.updatedAt).toLocaleString('es-GT')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {meta.totalPages > 1 && (
          <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
            <button
              type="button"
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={page <= 1}
              className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40"
            >
              Anterior
            </button>
            <span>
              Página {meta.page} de {meta.totalPages}
              {isFetching ? ' · actualizando…' : ''}
            </span>
            <button
              type="button"
              onClick={() => setPage((current) => Math.min(meta.totalPages, current + 1))}
              disabled={page >= meta.totalPages}
              className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40"
            >
              Siguiente
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
