'use client';

import Link from 'next/link';
import React, { useState } from 'react';
import { RoleGuard, useSession } from '../../../features/auth';
import { OutboxReprocessAction } from '../../../features/outbox';
import { usePosDeliveries } from '../../../features/pos-deliveries';
import type { PosDeliveryStatus } from '../../../features/pos-deliveries';

const PAGE_SIZE = 15;
const STATUS_OPTIONS: Array<{ value: PosDeliveryStatus | ''; label: string }> = [
  { value: '', label: 'Todos los estados' },
  { value: 'PENDING', label: 'Pendiente' },
  { value: 'PROCESSING', label: 'En proceso' },
  { value: 'RETRY_SCHEDULED', label: 'Reprogramado' },
  { value: 'SUCCESS', label: 'Completado' },
  { value: 'DEAD_LETTER', label: 'Dead letter' },
];

const STATUS_BADGE: Record<PosDeliveryStatus, string> = {
  PENDING: 'bg-slate-50 border-slate-200 text-slate-700',
  PROCESSING: 'bg-cyan-50 border-cyan-200 text-cyan-700',
  RETRY_SCHEDULED: 'bg-amber-50 border-amber-200 text-amber-800',
  SUCCESS: 'bg-emerald-50 border-emerald-200 text-emerald-700',
  DEAD_LETTER: 'bg-rose-50 border-rose-200 text-rose-700',
};

export default function OperationsPosDeliveriesPage() {
  return (
    <RoleGuard allowedRoles={['INVENTORY', 'LOGISTICS', 'ADMIN']}>
      <PosDeliveriesPanel />
    </RoleGuard>
  );
}

function PosDeliveriesPanel() {
  const { user } = useSession();
  const isAdmin = Boolean(user?.roles.includes('ADMIN'));

  const [status, setStatus] = useState<PosDeliveryStatus | ''>('');
  const [storeId, setStoreId] = useState('');
  const [sku, setSku] = useState('');
  const [page, setPage] = useState(1);

  const { deliveries, meta, isLoading, isFetching, isError, error } =
    usePosDeliveries({
      status: status || undefined,
      storeId: storeId || undefined,
      sku: sku || undefined,
      page,
      limit: PAGE_SIZE,
    });

  function resetToFirstPage() {
    setPage(1);
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-6">
        <span className="text-xs font-bold uppercase tracking-wider text-amber-700">
          Operaciones & Logística
        </span>
        <h1 className="mt-1 text-2xl font-black text-slate-900">
          Entregas de Eventos POS
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-600">
          Estado de entrega de eventos de inventario a las 32 tiendas. Una
          tienda caída solo afecta sus propias entregas: el resto sigue
          entregándose con normalidad.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as PosDeliveryStatus | '');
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
            value={storeId}
            onChange={(event) => {
              setStoreId(event.target.value);
              resetToFirstPage();
            }}
            placeholder="ID de tienda, ej. STORE-07"
            className="rounded-lg border border-slate-200 px-3 py-2 text-xs focus:border-slate-400 focus:outline-none"
          />
          <input
            type="text"
            value={sku}
            onChange={(event) => {
              setSku(event.target.value);
              resetToFirstPage();
            }}
            placeholder="UUID o código de SKU"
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
        ) : deliveries.length === 0 ? (
          <p className="py-12 text-center text-xs text-slate-400">
            Ninguna entrega coincide con los filtros aplicados.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-500">
                  <th className="pb-2 pr-4 font-semibold">Tienda</th>
                  <th className="pb-2 pr-4 font-semibold">SKU</th>
                  <th className="pb-2 pr-4 font-semibold">Estado</th>
                  <th className="pb-2 pr-4 text-right font-semibold">Intentos</th>
                  <th className="pb-2 pr-4 font-semibold">Próximo intento</th>
                  <th className="pb-2 pr-4 font-semibold">Error</th>
                  {isAdmin && <th className="pb-2 font-semibold">Acciones</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {deliveries.map((delivery) => (
                  <tr key={delivery.id}>
                    <td className="py-2 pr-4">
                      <Link
                        href={`/operations/inventory/pos-deliveries/${encodeURIComponent(delivery.storeId)}`}
                        className="font-semibold text-slate-900 hover:underline"
                      >
                        {delivery.storeId}
                      </Link>
                    </td>
                    <td className="py-2 pr-4 font-mono text-[10px] text-slate-500">
                      {delivery.skuCode ?? '—'}
                    </td>
                    <td className="py-2 pr-4">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${STATUS_BADGE[delivery.status]}`}
                      >
                        {delivery.status}
                      </span>
                    </td>
                    <td className="py-2 pr-4 text-right">{delivery.attemptsInCycle}</td>
                    <td className="py-2 pr-4 text-slate-500">
                      {delivery.nextAttemptAt
                        ? new Date(delivery.nextAttemptAt).toLocaleString('es-GT')
                        : '—'}
                    </td>
                    <td className="py-2 pr-4 max-w-[16rem] truncate text-rose-600">
                      {delivery.lastErrorSanitized ?? '—'}
                    </td>
                    {isAdmin && (
                      <td className="py-2">
                        <OutboxReprocessAction
                          jobId={delivery.outboxJobId}
                          enabled={delivery.status === 'DEAD_LETTER'}
                        />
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
