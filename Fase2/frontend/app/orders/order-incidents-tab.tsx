'use client';

import React from 'react';
import Link from 'next/link';
import type { OrderDto } from './types';
import {
  useOrderIncidents,
  IncidentStatusBadge,
  IncidentTypeBadge,
} from '../features/incidents';

interface OrderIncidentsTabProps {
  order: OrderDto;
  isSupportView?: boolean;
}

export function OrderIncidentsTab({ order, isSupportView = false }: OrderIncidentsTabProps) {
  const { incidents, loading, error, refresh } = useOrderIncidents(order.id);

  const isEligibleOrder = [
    'PAID',
    'CONFIRMED',
    'PREPARING',
    'IN_TRANSIT',
    'DELIVERED',
  ].includes(order.status);

  return (
    <div className="space-y-6">
      {/* Banner */}
      <div className="p-4 rounded-xl bg-purple-50/60 border border-purple-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h4 className="text-sm font-semibold text-purple-950">
            Gestión de Incidencias, Cambios y Devoluciones
          </h4>
          <p className="text-xs text-purple-800 mt-0.5">
            Solicitudes de garantía, cambio de producto, reajuste de entrega y reembolsos auditados.
          </p>
        </div>

        {!isSupportView && isEligibleOrder && (
          <Link
            href={`/orders/${order.id}/incidents/new`}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-purple-600 hover:bg-purple-700 rounded-lg shadow-sm transition whitespace-nowrap self-start sm:self-auto"
          >
            <span>+</span>
            <span>Reportar Incidencia o Cambio</span>
          </Link>
        )}
      </div>

      {error && (
        <div className="p-4 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex justify-between items-center">
          <span>{error}</span>
          <button
            onClick={refresh}
            className="px-2.5 py-1 bg-white border border-rose-300 rounded font-semibold text-rose-700 hover:bg-rose-50"
          >
            Reintentar
          </button>
        </div>
      )}

      {loading ? (
        <div className="p-8 text-center text-slate-400 text-xs animate-pulse">
          Consultando incidencias vinculadas a la orden...
        </div>
      ) : incidents.length === 0 ? (
        <div className="p-8 border border-slate-200 rounded-xl bg-slate-50/50 text-center space-y-3">
          <svg className="w-10 h-10 mx-auto text-slate-400 stroke-current fill-none stroke-[1.5]" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
          </svg>
          <p className="text-sm text-slate-700 font-semibold">
            No hay incidencias registradas para esta orden
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {isEligibleOrder
              ? 'Si tuviste un problema con tu paquete, defectos de fábrica o necesitas cambio de dirección antes del despacho, puedes registrar una solicitud.'
              : 'Las solicitudes de cambio o devolución solo aplican sobre pedidos pagados o confirmados.'}
          </p>
          {!isSupportView && isEligibleOrder && (
            <div className="pt-2">
              <Link
                href={`/orders/${order.id}/incidents/new`}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-purple-600 hover:bg-purple-700 rounded-lg shadow-sm transition"
              >
                <span>Reportar problema con mi orden</span>
              </Link>
            </div>
          )}
        </div>
      ) : (
        <div className="border border-slate-200 rounded-xl overflow-hidden shadow-sm">
          <div className="p-4 bg-slate-50 border-b border-slate-200 flex justify-between items-center text-xs font-semibold text-slate-700">
            <span>{incidents.length} {incidents.length === 1 ? 'incidencia registrada' : 'incidencias registradas'}</span>
            <button
              onClick={refresh}
              className="text-purple-600 hover:text-purple-800 font-medium"
            >
              Actualizar
            </button>
          </div>

          <div className="divide-y divide-slate-200">
            {incidents.map((inc) => (
              <div key={inc.id} className="p-4 hover:bg-slate-50/50 transition flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-bold text-sm text-slate-900">
                      {inc.incidentNumber}
                    </span>
                    <IncidentStatusBadge status={inc.status} size="sm" />
                    <IncidentTypeBadge type={inc.type} size="sm" />
                  </div>
                  <p className="text-xs text-slate-600 line-clamp-2">
                    <span className="font-medium text-slate-700">Motivo:</span> {inc.reason}
                  </p>
                  <div className="text-[11px] text-slate-400 flex items-center gap-3">
                    <span>
                      Registrada el{' '}
                      {new Date(inc.createdAt).toLocaleString('es-GT', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}
                    </span>
                    {inc.items && inc.items.length > 0 && (
                      <span>• {inc.items.length} {inc.items.length === 1 ? 'producto' : 'productos'}</span>
                    )}
                    {inc.refundAmount !== undefined && inc.refundAmount > 0 && (
                      <span className="text-emerald-700 font-semibold font-mono">
                        • Reembolso: {inc.refundAmountFormatted || `GTQ ${(inc.refundAmount / 100).toFixed(2)}`}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 self-end sm:self-auto">
                  {isSupportView ? (
                    <Link
                      href={`/support/incidents/${inc.id}`}
                      className="px-3 py-1.5 text-xs font-semibold text-purple-700 bg-purple-50 hover:bg-purple-100 rounded-lg transition"
                    >
                      Gestionar en Soporte →
                    </Link>
                  ) : (
                    <Link
                      href={`/orders/${order.id}/incidents/${inc.id}`}
                      className="px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition"
                    >
                      Ver detalle y seguimiento →
                    </Link>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
