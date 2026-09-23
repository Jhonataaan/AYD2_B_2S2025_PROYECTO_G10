'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { apiClient } from '@/app/shared/http/api-client';
import { RoleGuard } from '@/app/features/auth';
import type {
  PaginatedShipmentsResponse,
  ShipmentMethod,
  ShipmentStatus,
  ShipmentSummaryDto,
} from './types';

const STATUS_BADGES: Record<ShipmentStatus, { label: string; bg: string; text: string; border: string }> = {
  GUIDE_PENDING: {
    label: 'Guía Pendiente',
    bg: 'bg-amber-50',
    text: 'text-amber-800',
    border: 'border-amber-200',
  },
  PREPARING: {
    label: 'En Preparación',
    bg: 'bg-blue-50',
    text: 'text-blue-800',
    border: 'border-blue-200',
  },
  IN_TRANSIT: {
    label: 'En Tránsito',
    bg: 'bg-purple-50',
    text: 'text-purple-800',
    border: 'border-purple-200',
  },
  DELIVERED: {
    label: 'Entregado',
    bg: 'bg-emerald-50',
    text: 'text-emerald-800',
    border: 'border-emerald-200',
  },
  INCIDENT: {
    label: 'Incidencia',
    bg: 'bg-rose-50',
    text: 'text-rose-800',
    border: 'border-rose-200',
  },
};

export default function OperationsShipmentsPage() {
  const [shipments, setShipments] = useState<ShipmentSummaryDto[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [methodFilter, setMethodFilter] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [autoRefresh, setAutoRefresh] = useState(false);

  const fetchShipments = useCallback(async () => {
    try {
      setLoading(true);
      const params: Record<string, string | number> = {
        page,
        limit: 10,
      };
      if (statusFilter) params.status = statusFilter;
      if (methodFilter) params.method = methodFilter;
      if (searchTerm.trim()) params.search = searchTerm.trim();

      const res = await apiClient.get<PaginatedShipmentsResponse>('/shipments', {
        params,
      });

      setShipments(res.data.data || []);
      setTotal(res.data.total || 0);
    } catch (err: any) {
      console.error('Error al cargar la bandeja de despachos:', err);
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, methodFilter, searchTerm]);

  useEffect(() => {
    fetchShipments();
  }, [fetchShipments]);

  // Polling opcional controlado para la bandeja operativa
  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(() => {
      fetchShipments();
    }, 10000);
    return () => clearInterval(interval);
  }, [autoRefresh, fetchShipments]);

  return (
    <RoleGuard allowedRoles={['LOGISTICS', 'ADMIN']}>
      <div className="mx-auto max-w-7xl space-y-8 pb-16 pt-4 px-4 sm:px-6">
        {/* Encabezado */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-6">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 rounded-full bg-slate-100 border border-slate-200 px-3 py-1 text-xs font-semibold text-slate-700">
              <span className="h-2 w-2 rounded-full bg-slate-900" />
              <span>Operaciones y Cadena de Suministro</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900">
              Bandeja Operativa de Despachos
            </h1>
            <p className="text-xs sm:text-sm text-slate-500">
              Control de preparación de pedidos, emisión de guías mediante LogiExpress y monitoreo de entregas.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setAutoRefresh(!autoRefresh)}
              className={`text-xs px-3.5 py-2 rounded-xl border font-semibold transition ${
                autoRefresh
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {autoRefresh ? '● Polling en vivo (10s)' : '○ Activar auto-refresco'}
            </button>

            <button
              type="button"
              onClick={() => fetchShipments()}
              className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 transition shadow-sm"
            >
              Refrescar
            </button>
          </div>
        </div>

        {/* Filtros */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col md:flex-row gap-4 items-stretch md:items-center justify-between">
          <div className="flex flex-wrap items-center gap-3 flex-1">
            <div className="relative flex-1 min-w-[200px] max-w-md">
              <input
                type="text"
                placeholder="Buscar por orden, guía o destinatario..."
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-900 focus:bg-white focus:border-slate-400 focus:outline-none transition"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 focus:outline-none"
            >
              <option value="">Todos los Estados</option>
              <option value="GUIDE_PENDING">Guía Pendiente</option>
              <option value="PREPARING">En Preparación</option>
              <option value="IN_TRANSIT">En Tránsito</option>
              <option value="DELIVERED">Entregado</option>
              <option value="INCIDENT">Incidencia</option>
            </select>

            <select
              value={methodFilter}
              onChange={(e) => {
                setMethodFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 focus:outline-none"
            >
              <option value="">Todos los Métodos</option>
              <option value="DELIVERY">Envío Domicilio (LogiExpress)</option>
              <option value="PICKUP">Recogida en Tienda</option>
            </select>
          </div>

          <div className="text-xs text-slate-500 font-mono self-end md:self-center">
            Total despachos: <span className="font-bold text-slate-800">{total}</span>
          </div>
        </div>

        {/* Tabla Operativa */}
        <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="py-3.5 px-5">Orden</th>
                  <th className="py-3.5 px-4">Origen Asignado</th>
                  <th className="py-3.5 px-4">Método</th>
                  <th className="py-3.5 px-4">Guía / Tracking</th>
                  <th className="py-3.5 px-4">Destinatario</th>
                  <th className="py-3.5 px-4">Artículos</th>
                  <th className="py-3.5 px-4">Estado</th>
                  <th className="py-3.5 px-4">Fecha</th>
                  <th className="py-3.5 px-5 text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading && shipments.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-slate-400">
                      <div className="animate-pulse space-y-2">
                        <div className="h-4 w-32 bg-slate-200 rounded mx-auto" />
                        <p className="text-xs">Cargando despachos...</p>
                      </div>
                    </td>
                  </tr>
                ) : shipments.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-slate-500">
                      No se encontraron despachos con los filtros seleccionados.
                    </td>
                  </tr>
                ) : (
                  shipments.map((s) => {
                    const badge = STATUS_BADGES[s.status] || {
                      label: s.status,
                      bg: 'bg-slate-100',
                      text: 'text-slate-700',
                      border: 'border-slate-200',
                    };

                    return (
                      <tr key={s.id} className="hover:bg-slate-50/80 transition">
                        <td className="py-4 px-5">
                          <span className="font-mono font-bold text-slate-900 block">
                            #{s.orderId.substring(0, 8)}...
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono">
                            {s.id.substring(0, 8)}
                          </span>
                        </td>

                        <td className="py-4 px-4">
                          <span className="font-semibold text-slate-800 block">
                            {s.originLocationName || s.originLocationId}
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono">
                            {s.originLocationId}
                          </span>
                        </td>

                        <td className="py-4 px-4 font-medium text-slate-600">
                          {s.method === 'PICKUP' ? (
                            <span className="inline-flex items-center gap-1 text-slate-700">
                              <span className="text-[10px] font-bold uppercase tracking-wider bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded">Tienda</span>
                              <span>Recogida</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-blue-700">
                              <span className="text-[10px] font-bold uppercase tracking-wider bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded">Ruta</span>
                              <span>Domicilio</span>
                            </span>
                          )}
                        </td>

                        <td className="py-4 px-4 font-mono font-semibold text-slate-800">
                          {s.trackingNumber || (
                            <span className="text-slate-400 italic">Pendiente</span>
                          )}
                        </td>

                        <td className="py-4 px-4">
                          <span className="font-semibold text-slate-800 block truncate max-w-[140px]">
                            {s.recipientName}
                          </span>
                          <span className="text-[10px] text-slate-400 truncate block max-w-[140px]">
                            {s.shippingAddress}
                          </span>
                        </td>

                        <td className="py-4 px-4 font-semibold text-slate-700">
                          {s.totalItems} {s.totalItems === 1 ? 'ud' : 'uds'}
                        </td>

                        <td className="py-4 px-4">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${badge.bg} ${badge.text} ${badge.border}`}
                          >
                            <span className="h-1.5 w-1.5 rounded-full bg-current" />
                            <span>{badge.label}</span>
                          </span>
                        </td>

                        <td className="py-4 px-4 text-[11px] text-slate-400 font-mono whitespace-nowrap">
                          {new Date(s.createdAt).toLocaleDateString('es-GT', {
                            day: '2-digit',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>

                        <td className="py-4 px-5 text-right">
                          <Link
                            href={`/operations/shipments/${s.id}`}
                            className="inline-flex items-center gap-1 rounded-xl bg-slate-100 hover:bg-slate-200 px-3 py-1.5 text-xs font-bold text-slate-800 transition"
                          >
                            <span>Detalle</span>
                            <span>→</span>
                          </Link>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Paginador */}
          {total > 10 && (
            <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs bg-slate-50/50">
              <span className="text-slate-500">
                Página {page} de {Math.ceil(total / 10)}
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage(page - 1)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1 font-semibold text-slate-700 disabled:opacity-40"
                >
                  Anterior
                </button>
                <button
                  type="button"
                  disabled={page * 10 >= total}
                  onClick={() => setPage(page + 1)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1 font-semibold text-slate-700 disabled:opacity-40"
                >
                  Siguiente
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </RoleGuard>
  );
}
