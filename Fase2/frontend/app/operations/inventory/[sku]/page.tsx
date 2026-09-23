'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import React, { useState } from 'react';
import { RoleGuard } from '../../../features/auth';
import { useSkuAvailability, useSkuMovements } from '../../../features/inventory';
import { usePosDeliveries } from '../../../features/pos-deliveries';
import type { PosDeliveryStatus } from '../../../features/pos-deliveries';

const MOVEMENTS_PAGE_SIZE = 10;

const MOVEMENT_TYPE_LABELS: Record<string, string> = {
  INBOUND: 'Entrada',
  OUTBOUND: 'Salida',
  ADJUSTMENT: 'Ajuste',
};

const POS_STATUS_BADGE: Record<PosDeliveryStatus, string> = {
  PENDING: 'bg-slate-50 border-slate-200 text-slate-700',
  PROCESSING: 'bg-cyan-50 border-cyan-200 text-cyan-700',
  RETRY_SCHEDULED: 'bg-amber-50 border-amber-200 text-amber-800',
  SUCCESS: 'bg-emerald-50 border-emerald-200 text-emerald-700',
  DEAD_LETTER: 'bg-rose-50 border-rose-200 text-rose-700',
};

export default function OperationsInventorySkuDetailPage() {
  return (
    <RoleGuard allowedRoles={['INVENTORY', 'LOGISTICS', 'ADMIN']}>
      <SkuDetailPanel />
    </RoleGuard>
  );
}

function SkuDetailPanel() {
  const params = useParams();
  const sku = params?.sku as string;
  const [page, setPage] = useState(1);

  const { availability, isLoading, isError, error } = useSkuAvailability(sku);
  const { movements, meta, isLoading: isMovementsLoading } = useSkuMovements(
    sku,
    page,
    MOVEMENTS_PAGE_SIZE,
  );
  const {
    deliveries: posDeliveries,
    isLoading: isPosDeliveriesLoading,
    isError: isPosDeliveriesError,
  } = usePosDeliveries({ sku, limit: 10 });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Ruta de navegación" className="flex items-center gap-2 text-xs text-slate-500">
          <Link href="/operations/inventory" className="hover:text-slate-900 transition">
            Inventario
          </Link>
          <span>/</span>
          <span className="font-semibold text-slate-900">{sku}</span>
        </nav>
        <Link
          href="/operations/inventory/movements/new"
          className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold uppercase tracking-wider text-white shadow-sm transition hover:bg-slate-800"
        >
          + Registrar movimiento
        </Link>
      </div>

      {isLoading ? (
        <div className="h-40 animate-pulse rounded-2xl bg-slate-100" />
      ) : isError || !availability ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm font-semibold text-rose-700">
          {error ?? 'No fue posible cargar el SKU solicitado.'}
        </div>
      ) : (
        <>
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h1 className="text-xl font-black text-slate-900">
                  {availability.product.name}
                </h1>
                <p className="font-mono text-xs text-slate-400">
                  SKU: {availability.skuCode}
                </p>
              </div>
              <div className="grid grid-cols-3 gap-4 text-center">
                <Stat label="Físico" value={availability.totalPhysical} />
                <Stat label="Reservado" value={availability.totalReserved} />
                <Stat
                  label="Disponible"
                  value={availability.totalAvailable}
                  emphasis
                />
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="mb-3 text-sm font-bold text-slate-900">
              Balance por ubicación ({availability.balances.length} de 34)
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-500">
                    <th className="pb-2 pr-4 font-semibold">Ubicación</th>
                    <th className="pb-2 pr-4 font-semibold">Tipo</th>
                    <th className="pb-2 pr-4 text-right font-semibold">Físico</th>
                    <th className="pb-2 pr-4 text-right font-semibold">Reservado</th>
                    <th className="pb-2 text-right font-semibold">Disponible</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {availability.balances.map((balance) => (
                    <tr key={balance.location.id}>
                      <td className="py-1.5 pr-4">{balance.location.name}</td>
                      <td className="py-1.5 pr-4 text-slate-400">
                        {balance.location.id}
                      </td>
                      <td className="py-1.5 pr-4 text-right">{balance.physical}</td>
                      <td className="py-1.5 pr-4 text-right">{balance.reserved}</td>
                      <td
                        className={`py-1.5 text-right font-bold ${
                          balance.available > 0 ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {balance.available}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="mb-3 text-sm font-bold text-slate-900">
              Historial de movimientos
            </h2>
            {isMovementsLoading ? (
              <div className="h-24 animate-pulse rounded-xl bg-slate-100" />
            ) : movements.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">
                Este SKU todavía no tiene movimientos registrados.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 text-slate-500">
                      <th className="pb-2 pr-4 font-semibold">Fecha (UTC)</th>
                      <th className="pb-2 pr-4 font-semibold">Ubicación</th>
                      <th className="pb-2 pr-4 font-semibold">Tipo</th>
                      <th className="pb-2 pr-4 text-right font-semibold">Cantidad</th>
                      <th className="pb-2 pr-4 text-right font-semibold">Físico resultante</th>
                      <th className="pb-2 font-semibold">Motivo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {movements.map((movement) => (
                      <tr key={movement.id}>
                        <td className="py-1.5 pr-4 text-slate-500">
                          {new Date(movement.createdAt).toISOString()}
                        </td>
                        <td className="py-1.5 pr-4">{movement.locationId}</td>
                        <td className="py-1.5 pr-4">
                          {MOVEMENT_TYPE_LABELS[movement.type] ?? movement.type}
                        </td>
                        <td
                          className={`py-1.5 pr-4 text-right font-bold ${
                            movement.quantity >= 0 ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          {movement.quantity >= 0 ? '+' : ''}
                          {movement.quantity}
                        </td>
                        <td className="py-1.5 pr-4 text-right">{movement.physicalAfter}</td>
                        <td className="py-1.5 text-slate-600">{movement.reason}</td>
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
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setPage((current) => Math.min(meta.totalPages, current + 1))
                  }
                  disabled={page >= meta.totalPages}
                  className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-40"
                >
                  Siguiente
                </button>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Sincronización POS</h2>
              <Link
                href={`/operations/inventory/pos-deliveries?sku=${encodeURIComponent(sku)}`}
                className="text-xs font-semibold text-slate-500 hover:text-slate-900 hover:underline"
              >
                Ver todas →
              </Link>
            </div>
            {isPosDeliveriesLoading ? (
              <div className="h-16 animate-pulse rounded-xl bg-slate-100" />
            ) : isPosDeliveriesError ? (
              <p className="py-4 text-center text-xs font-semibold text-rose-600">
                No fue posible cargar el estado de sincronización POS.
              </p>
            ) : posDeliveries.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-400">
                Este SKU todavía no generó eventos hacia el POS (solo aplica a
                movimientos en tiendas, no en centros de distribución).
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-100 text-slate-500">
                      <th className="pb-2 pr-4 font-semibold">Tienda</th>
                      <th className="pb-2 pr-4 font-semibold">Estado</th>
                      <th className="pb-2 pr-4 font-semibold">ACK</th>
                      <th className="pb-2 font-semibold">Error</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {posDeliveries.map((delivery) => (
                      <tr key={delivery.id}>
                        <td className="py-1.5 pr-4">
                          <Link
                            href={`/operations/inventory/pos-deliveries/${encodeURIComponent(delivery.storeId)}`}
                            className="font-semibold text-slate-900 hover:underline"
                          >
                            {delivery.storeId}
                          </Link>
                        </td>
                        <td className="py-1.5 pr-4">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${POS_STATUS_BADGE[delivery.status]}`}
                          >
                            {delivery.status}
                          </span>
                        </td>
                        <td className="py-1.5 pr-4">
                          {delivery.ack ? (
                            <span className="text-emerald-700 font-semibold">Sí</span>
                          ) : (
                            <span className="text-slate-400">No</span>
                          )}
                        </td>
                        <td className="py-1.5 max-w-[16rem] truncate text-rose-600">
                          {delivery.lastErrorSanitized ?? '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function Stat({
  label,
  value,
  emphasis = false,
}: {
  label: string;
  value: number;
  emphasis?: boolean;
}) {
  return (
    <div>
      <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
        {label}
      </p>
      <p
        className={`text-lg font-black ${emphasis ? 'text-emerald-700' : 'text-slate-900'}`}
      >
        {value}
      </p>
    </div>
  );
}
