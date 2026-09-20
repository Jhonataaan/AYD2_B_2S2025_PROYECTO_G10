'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import type { OrderStatus, OrderSummaryDto, PaginatedOrdersResultDto } from '../../orders/types';
import { RoleGuard } from '../../features/auth';
import { apiClient } from '@/app/shared/http/api-client';
import axios from 'axios';
import { OrderStatusBadge } from '../../orders/order-status-badge';

const STATUS_OPTIONS: { label: string; value: OrderStatus | '' }[] = [
  { label: 'Todos los estados', value: '' },
  { label: 'Pendiente de pago (PENDING_PAYMENT)', value: 'PENDING_PAYMENT' },
  { label: 'Pago en verificación (PAYMENT_UNKNOWN)', value: 'PAYMENT_UNKNOWN' },
  { label: 'Pagada (PAID)', value: 'PAID' },
  { label: 'Pendiente fiscal (PENDING_FISCAL)', value: 'PENDING_FISCAL' },
  { label: 'Confirmada (CONFIRMED)', value: 'CONFIRMED' },
  { label: 'En preparación (PREPARING)', value: 'PREPARING' },
  { label: 'En camino (IN_TRANSIT)', value: 'IN_TRANSIT' },
  { label: 'Entregada (DELIVERED)', value: 'DELIVERED' },
  { label: 'Cancelada (CANCELED)', value: 'CANCELED' },
  { label: 'Reembolsada (REFUNDED)', value: 'REFUNDED' },
];

function fetchSupportOrders(
  searchPage: number,
  queryInput: string,
  selectedStatus: OrderStatus | '',
) {
  const params: Record<string, string | number> = {
    page: searchPage,
    limit: 10,
  };
  if (queryInput.trim()) {
    params.query = queryInput.trim();
  }
  if (selectedStatus) {
    params.status = selectedStatus;
  }

  return apiClient.get<PaginatedOrdersResultDto>('/support/orders', { params });
}

export default function SupportOrdersPage() {
  return (
    <RoleGuard allowedRoles={['CALL_CENTER', 'ADMIN']}>
      <SupportOrdersScreen />
    </RoleGuard>
  );
}

function SupportOrdersScreen() {
  const [queryInput, setQueryInput] = useState('');
  const [selectedStatus, setSelectedStatus] = useState<OrderStatus | ''>('');
  const [page, setPage] = useState(1);

  const [results, setResults] = useState<OrderSummaryDto[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const applyResults = useCallback((data: PaginatedOrdersResultDto) => {
    setResults(data.items);
    setTotal(data.total);
    setTotalPages(data.totalPages);
    setPage(data.page);
  }, []);

  const applyError = useCallback((err: unknown) => {
    const msg = axios.isAxiosError(err)
      ? err.response?.data?.detail || err.response?.data?.message || err.message
      : (err as Error).message || 'Error al buscar órdenes en soporte';
    setError(msg);
  }, []);

  const performSearch = (searchPage = 1) => {
    setLoading(true);
    setError(null);

    fetchSupportOrders(searchPage, queryInput, selectedStatus)
      .then((res) => applyResults(res.data))
      .catch(applyError)
      .finally(() => {
        setLoading(false);
      });
  };

  useEffect(() => {
    let isMounted = true;

    fetchSupportOrders(1, '', '')
      .then((res) => {
        if (isMounted) applyResults(res.data);
      })
      .catch((err) => {
        if (isMounted) applyError(err);
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [applyError, applyResults]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    performSearch(1);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      {/* Header */}
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-900">Búsqueda de órdenes (Soporte)</h1>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Localización unificada de pedidos por número, correo de cliente o estado. Solo lectura auditada.
          </p>
        </div>

        <Link
          href="/support/customers"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-purple-700 bg-purple-50 hover:bg-purple-100 rounded-lg transition"
        >
          <span>Atención de clientes</span>
        </Link>
      </div>

      {/* Search Bar y Filters */}
      <form
        onSubmit={handleSearchSubmit}
        className="bg-white border border-slate-200 rounded-xl p-5 mb-6 shadow-sm space-y-4"
      >
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-7">
            <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
              Buscar orden o cliente
            </label>
            <input
              type="text"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder="Ej. ORD-2026..., cliente@megastore.com, o nombre..."
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 font-mono"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
              Estado
            </label>
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value as OrderStatus | '')}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 bg-white"
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2 flex items-end">
            <button
              type="submit"
              disabled={loading}
              className="w-full px-4 py-2 text-sm font-semibold text-white bg-purple-600 hover:bg-purple-700 rounded-lg transition disabled:opacity-50"
            >
              {loading ? 'Buscando...' : 'Buscar'}
            </button>
          </div>
        </div>
      </form>

      {/* Error Banner */}
      {error && (
        <div className="p-4 mb-6 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-sm">
          {error}
        </div>
      )}

      {/* Results Table */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 bg-slate-50/50 flex justify-between items-center text-xs font-medium text-slate-600">
          <span>Resultados: {total} órdenes encontradas</span>
          <span>Página {page} de {totalPages}</span>
        </div>

        {loading ? (
          <div className="p-12 text-center text-slate-400 text-sm animate-pulse">
            Buscando órdenes en el repositorio central...
          </div>
        ) : results.length === 0 ? (
          <div className="p-12 text-center text-slate-500">
            <p className="text-sm font-medium">No se encontraron órdenes con los criterios especificados.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-600">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Número de orden</th>
                  <th className="px-4 py-3">Canal</th>
                  <th className="px-4 py-3">Artículos</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3">Estado</th>
                  <th className="px-4 py-3">Fecha registro</th>
                  <th className="px-4 py-3 text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {results.map((ord) => (
                  <tr key={ord.id} className="hover:bg-slate-50/50">
                    <td className="px-4 py-3.5 font-mono font-bold text-slate-900 text-xs">
                      {ord.orderNumber}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600 font-medium">
                      {ord.channel}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-500">
                      {ord.itemsCount} unidades
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono font-bold text-slate-900 text-xs">
                      {ord.totalFormatted || `GTQ ${(ord.total.amountMinor / 100).toFixed(2)}`}
                    </td>
                    <td className="px-4 py-3.5">
                      <OrderStatusBadge status={ord.status} size="sm" />
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-400 font-mono">
                      {new Date(ord.createdAt).toLocaleString('es-GT', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <Link
                        href={`/support/orders/${ord.id}`}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-purple-600 hover:text-purple-800 bg-purple-50 hover:bg-purple-100 px-2.5 py-1 rounded transition"
                      >
                        Auditar orden →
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
              onClick={() => performSearch(page - 1)}
              className="px-3 py-1.5 border border-slate-200 rounded-md text-xs font-medium text-slate-600 bg-white hover:bg-slate-50 disabled:opacity-40"
            >
              ← Anterior
            </button>
            <span className="text-xs text-slate-500 font-medium">
              Página {page} de {totalPages}
            </span>
            <button
              disabled={page >= totalPages || loading}
              onClick={() => performSearch(page + 1)}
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
