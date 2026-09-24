'use client';

import React, { useEffect, useState, use } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { OrderDto } from '../../../orders/types';
import { RoleGuard } from '../../../features/auth';
import { apiClient } from '@/app/shared/http/api-client';
import axios from 'axios';
import { OrderStatusBadge } from '../../../orders/order-status-badge';
import { OrderDetailTabs } from '../../../orders/order-detail-tabs';

interface PageProps {
  params: Promise<{ orderId: string }>;
}

export default function SupportOrderDetailPage({ params }: PageProps) {
  const resolvedParams = use(params);
  const orderId = resolvedParams.orderId;

  return (
    <RoleGuard allowedRoles={['CALL_CENTER', 'ADMIN']}>
      <SupportOrderDetailScreen orderId={orderId} />
    </RoleGuard>
  );
}

function SupportOrderDetailScreen({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [order, setOrder] = useState<OrderDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    setLoading(true);
    setError(null);

    apiClient
      .get<OrderDto>(`/support/orders/${encodeURIComponent(orderId)}`)
      .then((res) => {
        if (!isMounted) return;
        setOrder(res.data);
      })
      .catch((err) => {
        if (!isMounted) return;
        const msg = axios.isAxiosError(err)
          ? err.response?.data?.detail || err.response?.data?.message || err.message
          : (err as Error).message || 'Error al cargar la orden en soporte';
        setError(msg);
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [orderId]);

  if (loading) {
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
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-800 text-xs font-black uppercase tracking-wider">
            INFO
          </div>
          <h2 className="text-lg font-bold text-slate-900 mb-2">
            No se pudo acceder a la orden
          </h2>
          <p className="text-sm text-slate-600 mb-6">
            {error || 'La orden no fue encontrada o no cuenta con los permisos necesarios.'}
          </p>
          <div className="flex justify-center gap-3">
            <Link
              href="/support/orders"
              className="px-4 py-2 text-xs font-semibold text-white bg-purple-600 hover:bg-purple-700 rounded-lg transition"
            >
              Volver al buscador de soporte
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      {/* Top audit banner */}
      <div className="mb-4 p-3 bg-purple-50 border border-purple-200 rounded-lg text-xs text-purple-900 flex items-center justify-between">
        <span className="flex items-center gap-1.5 font-medium">
          <span>Acceso registrado en auditoría: support.audit_logs (acción: SUPPORT_ORDER_VIEW)</span>
        </span>
        <span className="text-[10px] text-purple-700">Modo Solo Lectura</span>
      </div>

      {/* Breadcrumb */}
      <div className="mb-4">
        <Link
          href="/support/orders"
          className="text-xs font-medium text-slate-500 hover:text-purple-600 inline-flex items-center gap-1 transition"
        >
          <span>←</span>
          <span>Volver al buscador de soporte</span>
        </Link>
      </div>

      {/* Header card */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 mb-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-xs px-2 py-0.5 rounded bg-purple-100 text-purple-800 font-semibold uppercase tracking-wider">
              Soporte
            </span>
            <h1 className="text-xl sm:text-2xl font-bold font-mono text-slate-900">
              {order.orderNumber}
            </h1>
            <OrderStatusBadge status={order.status} size="lg" />
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Cliente ID: <span className="font-mono text-slate-700">{order.customerId}</span> • Canal: {order.channel} • Registrada:{' '}
            {new Date(order.createdAt).toLocaleString('es-GT', {
              dateStyle: 'medium',
              timeStyle: 'short',
            })}
          </p>
        </div>

        <div className="text-left sm:text-right border-t sm:border-t-0 pt-3 sm:pt-0 border-slate-100">
          <span className="block text-xs uppercase tracking-wide text-slate-400 font-medium">
            Total facturado
          </span>
          <span className="font-mono font-extrabold text-2xl text-purple-700">
            {order.totalFormatted || `GTQ ${(order.total.amountMinor / 100).toFixed(2)}`}
          </span>
        </div>
      </div>

      {/* Tabs with isSupportView=true */}
      <OrderDetailTabs order={order} isSupportView={true} />
    </div>
  );
}
