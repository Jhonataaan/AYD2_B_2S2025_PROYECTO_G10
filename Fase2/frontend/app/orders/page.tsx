'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { OrderStatus, OrderSummaryDto, PaginatedOrdersResultDto } from './types';
import { useSession } from '../features/auth';
import { apiClient } from '@/app/shared/http/api-client';
import axios from 'axios';
import { OrderStatusBadge } from './order-status-badge';

const FILTER_OPTIONS: { label: string; value: OrderStatus | 'ALL' }[] = [
  { label: 'Todos', value: 'ALL' },
  { label: 'Pendiente de pago', value: 'PENDING_PAYMENT' },
  { label: 'Confirmadas', value: 'CONFIRMED' },
  { label: 'En preparación', value: 'PREPARING' },
  { label: 'En camino', value: 'IN_TRANSIT' },
  { label: 'Entregadas', value: 'DELIVERED' },
  { label: 'Canceladas', value: 'CANCELED' },
];

export default function OrdersPage() {
  const router = useRouter();
  const { isAuthenticated, isLoading: authLoading } = useSession();

  const [orders, setOrders] = useState<OrderSummaryDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<OrderStatus | 'ALL'>('ALL');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.push('/login?redirect=/orders');
    }
  }, [authLoading, isAuthenticated, router]);

  useEffect(() => {
    if (!isAuthenticated) return;

    let isMounted = true;
    setLoading(true);
    setError(null);

    const params: Record<string, string | number> = {
      page,
      limit: 10,
    };
    if (statusFilter !== 'ALL') {
      params.status = statusFilter;
    }

    apiClient
      .get<PaginatedOrdersResultDto>('/customers/me/orders', { params })
      .then((res) => {
        if (!isMounted) return;
        setOrders(res.data.items);
        setTotalPages(res.data.totalPages);
        setTotalCount(res.data.total);
      })
      .catch((err) => {
        if (!isMounted) return;
        const msg = axios.isAxiosError(err)
          ? err.response?.data?.detail || err.response?.data?.message || err.message
          : (err as Error).message || 'Error al cargar las órdenes';
        setError(msg);
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [isAuthenticated, statusFilter, page]);

  if (authLoading) {
    return (
      <div className="max-w-6xl mx-auto px-4 py-12">
        <div className="animate-pulse space-y-4">
          <div className="h-8 bg-slate-200 rounded w-1/4"></div>
          <div className="h-4 bg-slate-200 rounded w-1/2"></div>
          <div className="h-64 bg-slate-200 rounded-lg"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      {/* Header */}
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Mis pedidos</h1>
          <p className="text-sm text-slate-500 mt-1">
            Consulta el historial, seguimiento y estado de tus compras omnicanal.
          </p>
        </div>
        <Link
          href="/products"
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg transition"
        >
          <span>Explorar tienda</span>
        </Link>
      </div>

      {/* Filter Tabs */}
      <div className="flex gap-2 overflow-x-auto pb-3 mb-6 scrollbar-thin">
        {FILTER_OPTIONS.map((opt) => {
          const isSelected = statusFilter === opt.value;
          return (
            <button
              key={opt.value}
              onClick={() => {
                setStatusFilter(opt.value);
                setPage(1);
              }}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition ${
                isSelected
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* Error state */}
      {error && (
        <div className="p-4 mb-6 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-center justify-between">
          <span>{error}</span>
          <button
            onClick={() => setPage((p) => p)}
            className="underline font-medium hover:text-rose-950 text-xs ml-4"
          >
            Reintentar
          </button>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="animate-pulse bg-white p-5 rounded-xl border border-slate-200 h-24 flex items-center justify-between"
            >
              <div className="space-y-2 w-1/3">
                <div className="h-4 bg-slate-200 rounded w-3/4"></div>
                <div className="h-3 bg-slate-200 rounded w-1/2"></div>
              </div>
              <div className="h-6 bg-slate-200 rounded w-24"></div>
            </div>
          ))}
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && orders.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <h3 className="text-lg font-semibold text-slate-800 mb-1">
            {statusFilter === 'ALL'
              ? 'No tienes pedidos registrados todavía'
              : 'No hay pedidos con el estado seleccionado'}
          </h3>
          <p className="text-sm text-slate-500 max-w-md mx-auto mb-6">
            Cuando realices una compra desde la web, la aplicación o en tiendas, podrás ver su estado y avance en tiempo real aquí.
          </p>
          <Link
            href="/products"
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition"
          >
            Ir al catálogo
          </Link>
        </div>
      )}

      {/* Orders List */}
      {!loading && !error && orders.length > 0 && (
        <div className="space-y-4">
          <div className="text-xs text-slate-500 font-medium px-1">
            Mostrando {orders.length} de {totalCount} {totalCount === 1 ? 'pedido' : 'pedidos'}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 shadow-sm overflow-hidden">
            {orders.map((order) => {
              const formattedDate = new Date(order.createdAt).toLocaleDateString('es-GT', {
                year: 'numeric',
                month: 'short',
                day: 'numeric',
              });

              return (
                <div
                  key={order.id}
                  className={`p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition ${
                    order.shipmentStatus === 'INCIDENT'
                      ? 'border-l-4 border-l-rose-500 bg-rose-50/40'
                      : 'hover:bg-slate-50/60'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="font-mono font-bold text-slate-900 text-sm">
                        {order.orderNumber}
                      </span>
                      {order.shipmentStatus === 'INCIDENT' ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-900 border border-rose-300 shadow-sm">
                          <span className="h-2 w-2 rounded-full bg-rose-600 animate-pulse" />
                          <span>Pagada con Incidencia de Entrega</span>
                        </span>
                      ) : (
                        <OrderStatusBadge status={order.status} size="sm" />
                      )}
                      <span className="text-xs text-slate-400 bg-slate-100 px-2 py-0.5 rounded">
                        Canal: {order.channel}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 flex items-center gap-3">
                      <span>Fecha: {formattedDate}</span>
                      <span>•</span>
                      <span>
                        {order.itemsCount} {order.itemsCount === 1 ? 'artículo' : 'artículos'}
                      </span>
                    </div>
                    {order.shipmentStatus === 'INCIDENT' && (
                      <div className="mt-2 rounded-xl bg-rose-100/70 border border-rose-200 p-2.5 text-xs text-rose-900 flex items-start gap-2">
                        <div>
                          <span className="font-bold block text-rose-950">Inconveniente reportado en el despacho</span>
                          <span className="text-rose-700">El transportista LogiExpress reportó una incidencia al emitir o entregar la guía. Pulsa en revisar para consultar el motivo.</span>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-6 pt-3 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                    <div className="text-right">
                      <span className="block text-xs text-slate-400">Total</span>
                      <span className="font-mono font-bold text-base text-slate-900">
                        {order.totalFormatted || `GTQ ${(order.total.amountMinor / 100).toFixed(2)}`}
                      </span>
                    </div>

                    <Link
                      href={`/orders/${order.id}`}
                      className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition ${
                        order.shipmentStatus === 'INCIDENT'
                          ? 'bg-rose-700 hover:bg-rose-800 text-white shadow-sm'
                          : 'text-blue-600 bg-blue-50 hover:bg-blue-100'
                      }`}
                    >
                      {order.shipmentStatus === 'INCIDENT' ? 'Revisar Incidencia →' : 'Ver detalle →'}
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-4 px-1">
              <button
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 border border-slate-200 rounded-md text-xs font-medium text-slate-600 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                ← Anterior
              </button>
              <span className="text-xs text-slate-500 font-medium">
                Página {page} de {totalPages}
              </span>
              <button
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1.5 border border-slate-200 rounded-md text-xs font-medium text-slate-600 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Siguiente →
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
