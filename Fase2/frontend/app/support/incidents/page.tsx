'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { RoleGuard } from '@/app/features/auth';
import {
  useIncidentsList,
  IncidentStatusBadge,
  IncidentTypeBadge,
  type IncidentStatus,
  type IncidentType,
} from '@/app/features/incidents';

const STATUS_FILTER_OPTIONS: { label: string; value: IncidentStatus | '' }[] = [
  { label: 'Todos los estados', value: '' },
  { label: 'Reportadas (Pendientes de revisión)', value: 'REPORTED' },
  { label: 'Aprobadas (Listas para procesar)', value: 'APPROVED' },
  { label: 'Procesadas y Compensadas', value: 'PROCESSED' },
  { label: 'Compensación Pendiente', value: 'COMPENSATING_PENDING' },
  { label: 'Rechazadas', value: 'REJECTED' },
  { label: 'Canceladas', value: 'CANCELLED' },
];

const TYPE_FILTER_OPTIONS: { label: string; value: IncidentType | '' }[] = [
  { label: 'Todos los tipos', value: '' },
  { label: 'Devolución / Reembolso (RETURN)', value: 'RETURN' },
  { label: 'Cambio de Producto (CHANGE)', value: 'CHANGE' },
  { label: 'Cambio de Entrega (DELIVERY_CHANGE)', value: 'DELIVERY_CHANGE' },
];

export default function SupportIncidentsPage() {
  return (
    <RoleGuard allowedRoles={['CALL_CENTER', 'ADMIN']}>
      <SupportIncidentsScreen />
    </RoleGuard>
  );
}

function SupportIncidentsScreen() {
  const [selectedStatus, setSelectedStatus] = useState<IncidentStatus | ''>('');
  const [selectedType, setSelectedType] = useState<IncidentType | ''>('');

  const { items, total, totalPages, page, loading, error, updateFilters, refresh } =
    useIncidentsList({ limit: 10 });

  const handleStatusChange = (status: IncidentStatus | '') => {
    setSelectedStatus(status);
    updateFilters({ status: status || undefined, page: 1 });
  };

  const handleTypeChange = (type: IncidentType | '') => {
    setSelectedType(type);
    updateFilters({ type: type || undefined, page: 1 });
  };

  const handlePageChange = (newPage: number) => {
    updateFilters({ page: newPage });
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      {/* Header */}
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-slate-900">
              Gestión de Incidencias y Devoluciones
            </h1>
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-800 border border-purple-200">
              Mesa de Ayuda
            </span>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Revisión, aprobación, rechazo y procesamiento de reembolsos e inventario de reclamos de clientes.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/support/orders"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition"
          >
            <span>Buscar Órdenes</span>
          </Link>
          <button
            onClick={() => refresh()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-purple-700 bg-purple-50 hover:bg-purple-100 rounded-lg transition"
          >
            <svg className="w-3.5 h-3.5 stroke-current fill-none stroke-2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            <span>Actualizar</span>
          </button>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 mb-6 shadow-sm">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-6">
            <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
              Filtrar por Estado
            </label>
            <select
              value={selectedStatus}
              onChange={(e) => handleStatusChange(e.target.value as IncidentStatus | '')}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 bg-white"
            >
              {STATUS_FILTER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-6">
            <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
              Filtrar por Tipo
            </label>
            <select
              value={selectedType}
              onChange={(e) => handleTypeChange(e.target.value as IncidentType | '')}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 bg-white"
            >
              {TYPE_FILTER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Error Banner */}
      {error && (
        <div className="p-4 mb-6 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-sm">
          {error}
        </div>
      )}

      {/* Results Table */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 bg-slate-50/50 flex justify-between items-center text-xs font-medium text-slate-600">
          <span>Total: {total} incidencias registradas</span>
          <span>Página {page} de {totalPages}</span>
        </div>

        {loading ? (
          <div className="p-12 text-center text-slate-400 text-sm animate-pulse">
            Consultando repositorio de incidencias...
          </div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center text-slate-500 space-y-2">
            <svg className="w-10 h-10 mx-auto text-slate-400 stroke-current fill-none stroke-[1.5]" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
            <p className="text-sm font-semibold text-slate-700">
              No hay incidencias que coincidan con los filtros
            </p>
            <p className="text-xs text-slate-400">
              Las nuevas incidencias reportadas por clientes aparecerán aquí en tiempo real.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-600">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">No. Incidencia</th>
                  <th className="px-4 py-3">Orden</th>
                  <th className="px-4 py-3">Tipo</th>
                  <th className="px-4 py-3">Estado</th>
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3 text-right">Monto</th>
                  <th className="px-4 py-3">Fecha registro</th>
                  <th className="px-4 py-3 text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {items.map((inc) => (
                  <tr key={inc.id} className="hover:bg-slate-50/50">
                    <td className="px-4 py-3.5 font-mono font-bold text-slate-900 text-xs">
                      {inc.incidentNumber}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs text-blue-600 font-medium">
                      <Link href={`/support/orders/${inc.orderId}`} className="hover:underline">
                        {inc.orderNumber || inc.orderId.substring(0, 8)}
                      </Link>
                    </td>
                    <td className="px-4 py-3.5">
                      <IncidentTypeBadge type={inc.type} size="sm" />
                    </td>
                    <td className="px-4 py-3.5">
                      <IncidentStatusBadge status={inc.status} size="sm" />
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-700">
                      {inc.customerName || inc.customerId.substring(0, 8)}
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono font-bold text-slate-900 text-xs">
                      {inc.refundAmount !== undefined && inc.refundAmount > 0
                        ? inc.refundAmountFormatted || `GTQ ${(inc.refundAmount / 100).toFixed(2)}`
                        : '-'}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-400 font-mono">
                      {new Date(inc.createdAt).toLocaleString('es-GT', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <Link
                        href={`/support/incidents/${inc.id}`}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-purple-700 hover:text-purple-900 bg-purple-50 hover:bg-purple-100 px-3 py-1.5 rounded-lg transition"
                      >
                        Gestionar →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Footer */}
        {totalPages > 1 && (
          <div className="p-4 border-t border-slate-200 flex justify-between items-center bg-slate-50/50">
            <button
              disabled={page <= 1 || loading}
              onClick={() => handlePageChange(page - 1)}
              className="px-3 py-1.5 border border-slate-200 rounded-md text-xs font-medium text-slate-600 bg-white hover:bg-slate-50 disabled:opacity-40"
            >
              ← Anterior
            </button>
            <span className="text-xs text-slate-500 font-medium">
              Página {page} de {totalPages}
            </span>
            <button
              disabled={page >= totalPages || loading}
              onClick={() => handlePageChange(page + 1)}
              className="px-3 py-1.5 border border-slate-200 rounded-md text-xs font-medium text-slate-600 bg-white hover:bg-slate-50 disabled:opacity-40"
            >
              Siguiente →
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
