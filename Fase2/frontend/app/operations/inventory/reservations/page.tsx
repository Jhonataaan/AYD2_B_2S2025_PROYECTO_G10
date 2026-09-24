'use client';

import React, { useState } from 'react';
import { RoleGuard, useSession } from '../../../features/auth';
import { useReleaseReservation, useReservationsList } from '../../../features/reservations';
import type { ReservationStatus } from '../../../features/reservations';

const PAGE_SIZE = 15;
const STATUS_OPTIONS: Array<{ value: ReservationStatus | ''; label: string }> = [
  { value: '', label: 'Todos los estados' },
  { value: 'ACTIVE', label: 'Activas' },
  { value: 'CONSUMED', label: 'Consumidas' },
  { value: 'RELEASED', label: 'Liberadas' },
  { value: 'EXPIRED', label: 'Vencidas' },
];

const STATUS_BADGE: Record<ReservationStatus, string> = {
  ACTIVE: 'bg-blue-50 border-blue-200 text-blue-700',
  CONSUMED: 'bg-emerald-50 border-emerald-200 text-emerald-700',
  RELEASED: 'bg-slate-100 border-slate-200 text-slate-600',
  EXPIRED: 'bg-rose-50 border-rose-200 text-rose-700',
};

export default function OperationsReservationsPage() {
  return (
    <RoleGuard allowedRoles={['INVENTORY', 'LOGISTICS', 'ADMIN']}>
      <ReservationsPanel />
    </RoleGuard>
  );
}

function ReservationsPanel() {
  const { user } = useSession();
  const isAdmin = Boolean(user?.roles.includes('ADMIN'));

  const [status, setStatus] = useState<ReservationStatus | ''>('');
  const [customerId, setCustomerId] = useState('');
  const [sku, setSku] = useState('');
  const [page, setPage] = useState(1);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  const { reservations, meta, isLoading, isFetching, isError, error } =
    useReservationsList({
      status: status || undefined,
      customerId: customerId || undefined,
      sku: sku || undefined,
      page,
      limit: PAGE_SIZE,
    });
  const { release, isReleasing } = useReleaseReservation();

  function resetToFirstPage() {
    setPage(1);
  }

  async function confirmRelease(id: string) {
    await release(id).catch(() => {});
    setConfirmingId(null);
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-6">
        <span className="text-xs font-bold uppercase tracking-wider text-amber-700">
          Operaciones & Logística
        </span>
        <h1 className="mt-1 text-2xl font-black text-slate-900">
          Reservas Temporales de Inventario
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-600">
          Reservas activas, consumidas, liberadas y vencidas, con su ubicación
          asignada y expiración. El stock reservado se libera automáticamente
          al vencer (worker de expiración) o manualmente.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as ReservationStatus | '');
              resetToFirstPage();
            }}
            className="rounded-lg border border-slate-200 px-3 py-2 text-xs"
          >
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={sku}
            onChange={(event) => {
              setSku(event.target.value);
              resetToFirstPage();
            }}
            placeholder="UUID o código de SKU"
            className="rounded-lg border border-slate-200 px-3 py-2 text-xs focus:border-slate-400 focus:outline-none"
          />
          <input
            type="text"
            value={customerId}
            onChange={(event) => {
              setCustomerId(event.target.value);
              resetToFirstPage();
            }}
            placeholder="UUID de cliente"
            className="rounded-lg border border-slate-200 px-3 py-2 text-xs focus:border-slate-400 focus:outline-none sm:col-span-2"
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
          <p className="py-8 text-center text-xs font-semibold text-rose-600">{error}</p>
        ) : reservations.length === 0 ? (
          <p className="py-12 text-center text-xs text-slate-400">
            Ninguna reserva coincide con los filtros aplicados.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-500">
                  <th className="pb-2 pr-4 font-semibold">Reserva</th>
                  <th className="pb-2 pr-4 font-semibold">Cliente</th>
                  <th className="pb-2 pr-4 font-semibold">Ítems (SKU · ubicación · cant.)</th>
                  <th className="pb-2 pr-4 font-semibold">Estado</th>
                  <th className="pb-2 pr-4 font-semibold">Expira</th>
                  {isAdmin && <th className="pb-2 font-semibold">Acciones</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {reservations.map((reservation) => (
                  <tr key={reservation.id}>
                    <td className="py-2 pr-4 font-mono text-[10px] text-slate-500">
                      {reservation.id.slice(0, 8)}…
                    </td>
                    <td className="py-2 pr-4 font-mono text-[10px] text-slate-500">
                      {reservation.customerId.slice(0, 8)}…
                    </td>
                    <td className="py-2 pr-4">
                      <ul className="space-y-0.5">
                        {reservation.items.map((item) => (
                          <li key={`${reservation.id}-${item.skuId}`}>
                            <span className="font-mono text-[10px] text-slate-500">
                              {item.skuCode}
                            </span>{' '}
                            · {item.locationId} · {item.quantity} un.
                          </li>
                        ))}
                      </ul>
                    </td>
                    <td className="py-2 pr-4">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${STATUS_BADGE[reservation.status]}`}
                      >
                        {reservation.status}
                      </span>
                    </td>
                    <td className="py-2 pr-4 text-slate-500">
                      {new Date(reservation.expiresAt).toLocaleString('es-GT')}
                    </td>
                    {isAdmin && (
                      <td className="py-2">
                        {reservation.status !== 'ACTIVE' ? (
                          <span className="text-slate-300">—</span>
                        ) : confirmingId === reservation.id ? (
                          <div className="flex items-center gap-2">
                            <span className="text-rose-600">¿Confirmar?</span>
                            <button
                              type="button"
                              disabled={isReleasing}
                              onClick={() => void confirmRelease(reservation.id)}
                              className="rounded-lg bg-rose-600 px-2 py-1 text-white font-semibold disabled:opacity-50"
                            >
                              Sí, liberar
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmingId(null)}
                              className="rounded-lg border border-slate-200 px-2 py-1"
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmingId(reservation.id)}
                            className="rounded-lg border border-rose-200 px-2 py-1 text-rose-600 font-semibold hover:bg-rose-50"
                          >
                            Liberar
                          </button>
                        )}
                      </td>
                    )}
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
