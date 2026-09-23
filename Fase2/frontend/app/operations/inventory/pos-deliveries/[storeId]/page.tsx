'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import React, { useState } from 'react';
import { RoleGuard, useSession } from '../../../../features/auth';
import { OutboxReprocessAction } from '../../../../features/outbox';
import { usePosDeliveriesForStore } from '../../../../features/pos-deliveries';
import type { PosDeliveryStatus } from '../../../../features/pos-deliveries';

const PAGE_SIZE = 15;

const STATUS_BADGE: Record<PosDeliveryStatus, string> = {
  PENDING: 'bg-slate-50 border-slate-200 text-slate-700',
  PROCESSING: 'bg-cyan-50 border-cyan-200 text-cyan-700',
  RETRY_SCHEDULED: 'bg-amber-50 border-amber-200 text-amber-800',
  SUCCESS: 'bg-emerald-50 border-emerald-200 text-emerald-700',
  DEAD_LETTER: 'bg-rose-50 border-rose-200 text-rose-700',
};

export default function OperationsPosDeliveryStoreDetailPage() {
  return (
    <RoleGuard allowedRoles={['INVENTORY', 'LOGISTICS', 'ADMIN']}>
      <StoreDeliveriesPanel />
    </RoleGuard>
  );
}

function StoreDeliveriesPanel() {
  const params = useParams();
  const storeId = params?.storeId as string;
  const { user } = useSession();
  const isAdmin = Boolean(user?.roles.includes('ADMIN'));
  const [page, setPage] = useState(1);

  const { deliveries, meta, isLoading, isFetching, isError, error } =
    usePosDeliveriesForStore(storeId, { page, limit: PAGE_SIZE });

  const downCount = deliveries.filter(
    (delivery) => delivery.status === 'RETRY_SCHEDULED' || delivery.status === 'DEAD_LETTER',
  ).length;

  return (
    <div className="space-y-6">
      <nav aria-label="Ruta de navegación" className="flex items-center gap-2 text-xs text-slate-500">
        <Link href="/operations/inventory" className="hover:text-slate-900 transition">
          Inventario
        </Link>
        <span>/</span>
        <Link href="/operations/inventory/pos-deliveries" className="hover:text-slate-900 transition">
          Entregas POS
        </Link>
        <span>/</span>
        <span className="font-semibold text-slate-900">{storeId}</span>
      </nav>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-black text-slate-900">
              Sincronización POS — {storeId}
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              Historial de eventos de inventario entregados a esta tienda.
            </p>
          </div>
          {downCount > 0 && (
            <span className="rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-bold text-rose-700">
              {downCount} entrega(s) con problemas
            </span>
          )}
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
            Esta tienda todavía no tiene entregas registradas.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-500">
                  <th className="pb-2 pr-4 font-semibold">Evento</th>
                  <th className="pb-2 pr-4 font-semibold">SKU</th>
                  <th className="pb-2 pr-4 font-semibold">Estado</th>
                  <th className="pb-2 pr-4 text-right font-semibold">Intentos</th>
                  <th className="pb-2 pr-4 font-semibold">ACK</th>
                  <th className="pb-2 pr-4 font-semibold">Error</th>
                  {isAdmin && <th className="pb-2 font-semibold">Acciones</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {deliveries.map((delivery) => (
                  <tr key={delivery.id}>
                    <td className="py-2 pr-4 font-mono text-[10px] text-slate-500">
                      {delivery.eventId.slice(0, 8)}…
                    </td>
                    <td className="py-2 pr-4">
                      {delivery.productName ?? delivery.skuCode ?? '—'}
                      {delivery.skuCode && (
                        <div className="font-mono text-[10px] text-slate-400">
                          {delivery.skuCode}
                        </div>
                      )}
                    </td>
                    <td className="py-2 pr-4">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${STATUS_BADGE[delivery.status]}`}
                      >
                        {delivery.status}
                      </span>
                    </td>
                    <td className="py-2 pr-4 text-right">{delivery.attemptsInCycle}</td>
                    <td className="py-2 pr-4">
                      {delivery.ack ? (
                        <span className="text-emerald-700 font-semibold">
                          Sí{delivery.ackedAt ? ` · ${new Date(delivery.ackedAt).toLocaleString('es-GT')}` : ''}
                        </span>
                      ) : (
                        <span className="text-slate-400">No</span>
                      )}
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
