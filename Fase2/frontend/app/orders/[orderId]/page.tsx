'use client';

import React, { useEffect, useState, use } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { OrderDto } from '../types';
import { useSession } from '../../features/auth';
import { apiClient } from '@/app/shared/http/api-client';
import axios from 'axios';
import { OrderStatusBadge } from '../order-status-badge';
import { OrderDetailTabs } from '../order-detail-tabs';

interface PageProps {
  params: Promise<{ orderId: string }>;
}

type OrderRequestState =
  | { key: string; status: 'success'; data: OrderDto }
  | { key: string; status: 'error'; error: string };

export default function OrderDetailPage({ params }: PageProps) {
  const resolvedParams = use(params);
  const orderId = resolvedParams.orderId;

  const router = useRouter();
  const { isAuthenticated, isLoading: authLoading } = useSession();

  const [retryCount, setRetryCount] = useState(0);
  const [requestState, setRequestState] = useState<OrderRequestState | null>(null);
  const requestKey = JSON.stringify([orderId, retryCount]);
  const currentRequest = requestState?.key === requestKey ? requestState : null;
  const loading = currentRequest === null;
  const order = currentRequest?.status === 'success' ? currentRequest.data : null;
  const error = currentRequest?.status === 'error' ? currentRequest.error : null;

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.push(`/login?redirect=/orders/${orderId}`);
    }
  }, [authLoading, isAuthenticated, router, orderId]);

  useEffect(() => {
    if (!isAuthenticated || !orderId) return;

    let isMounted = true;

    apiClient
      .get<OrderDto>(`/orders/${encodeURIComponent(orderId)}`)
      .then((res) => {
        if (!isMounted) return;
        setRequestState({ key: requestKey, status: 'success', data: res.data });
      })
      .catch((err) => {
        if (!isMounted) return;
        const msg = axios.isAxiosError(err)
          ? err.response?.data?.detail || err.response?.data?.message || err.message
          : (err as Error).message || 'Error al cargar el detalle de la orden';
        setRequestState({ key: requestKey, status: 'error', error: msg });
      });

    return () => {
      isMounted = false;
    };
  }, [isAuthenticated, orderId, requestKey]);

  if (authLoading || loading) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-12">
        <div className="animate-pulse space-y-4">
          <div className="h-6 bg-slate-200 rounded w-1/4"></div>
          <div className="h-10 bg-slate-200 rounded w-1/2"></div>
          <div className="h-64 bg-slate-200 rounded-xl"></div>
        </div>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-12">
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center max-w-lg mx-auto">
          <span className="text-4xl mb-3 block">⚠️</span>
          <h2 className="text-lg font-bold text-slate-900 mb-2">
            No se pudo cargar la orden
          </h2>
          <p className="text-sm text-slate-600 mb-6">
            {error || 'La orden solicitada no existe o no tiene permisos para consultarla.'}
          </p>
          <div className="flex justify-center gap-3">
            <button
              onClick={() => setRetryCount((count) => count + 1)}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition"
            >
              Reintentar
            </button>
            <Link
              href="/orders"
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition"
            >
              Volver a mis pedidos
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      {/* Navegación */}
      <div className="mb-4">
        <Link
          href="/orders"
          className="text-xs font-medium text-slate-500 hover:text-blue-600 inline-flex items-center gap-1 transition"
        >
          <span>←</span>
          <span>Volver al listado de pedidos</span>
        </Link>
      </div>

      {/* Banner de la orden */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 mb-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-bold font-mono text-slate-900">
              {order.orderNumber}
            </h1>
            <OrderStatusBadge status={order.status} size="lg" />
          </div>
          <p className="text-xs text-slate-500 mt-1">
            ID único: <span className="font-mono">{order.id}</span> • Registrada el{' '}
            {new Date(order.createdAt).toLocaleString('es-GT', {
              dateStyle: 'long',
              timeStyle: 'short',
            })}
          </p>
        </div>

        <div className="text-left sm:text-right border-t sm:border-t-0 pt-3 sm:pt-0 border-slate-100">
          <span className="block text-xs uppercase tracking-wide text-slate-400 font-medium">
            Total general
          </span>
          <span className="font-mono font-extrabold text-2xl text-blue-600">
            {order.totalFormatted || `GTQ ${(order.total.amountMinor / 100).toFixed(2)}`}
          </span>
        </div>
      </div>

      <OrderDetailTabs order={order} />
    </div>
  );
}
