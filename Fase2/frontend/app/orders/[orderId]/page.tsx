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
import { InvoiceCard } from './invoice-card';

interface PageProps {
  params: Promise<{ orderId: string }>;
}

export default function OrderDetailPage({ params }: PageProps) {
  const resolvedParams = use(params);
  const orderId = resolvedParams.orderId;

  const router = useRouter();
  const { isAuthenticated, isLoading: authLoading } = useSession();

  const [order, setOrder] = useState<OrderDto | null>(null);
  const [shipment, setShipment] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.push(`/login?redirect=/orders/${orderId}`);
    }
  }, [authLoading, isAuthenticated, router, orderId]);

  useEffect(() => {
    if (!isAuthenticated || !orderId) return;

    let isMounted = true;
    setLoading(true);
    setError(null);

    Promise.all([
      apiClient.get<OrderDto>(`/orders/${encodeURIComponent(orderId)}`),
      apiClient.get(`/orders/${encodeURIComponent(orderId)}/shipment`).catch(() => null),
    ])
      .then(([orderRes, shipmentRes]) => {
        if (!isMounted) return;
        setOrder(orderRes.data);
        if (shipmentRes) {
          setShipment(shipmentRes.data);
        }
      })
      .catch((err) => {
        if (!isMounted) return;
        const msg = axios.isAxiosError(err)
          ? err.response?.data?.detail || err.response?.data?.message || err.message
          : (err as Error).message || 'Error al cargar el detalle de la orden';
        setError(msg);
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [isAuthenticated, orderId]);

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
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-800 text-xs font-black uppercase tracking-wider">
            INFO
          </div>
          <h2 className="text-lg font-bold text-slate-900 mb-2">
            No se pudo cargar la orden
          </h2>
          <p className="text-sm text-slate-600 mb-6">
            {error || 'La orden solicitada no existe o no tiene permisos para consultarla.'}
          </p>
          <div className="flex justify-center gap-3">
            <button
              onClick={() => router.refresh()}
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
            {shipment?.status === 'INCIDENT' && (
              <span className="px-3 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-800 border border-rose-200">
                Incidencia en Despacho
              </span>
            )}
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

      {/* Alerta de Crédito a 30 días pendiente */}
      {order.status === 'CREDIT_PENDING' && (
        <div className="rounded-2xl border border-violet-200 bg-violet-50/70 p-5 mb-6 text-xs text-violet-950 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider bg-violet-200 text-violet-900 px-2 py-0.5 rounded">
                Crédito a 30 Días
              </span>
              <h3 className="font-bold text-sm text-violet-950">
                Solicitud de crédito en evaluación
              </h3>
            </div>
            <p className="text-violet-800 leading-relaxed max-w-2xl">
              Esta orden fue registrada bajo la modalidad de compra ahora y paga en 30 días. Puedes consultar el estado del trámite en vivo o cambiar a pago con tarjeta en caso de requerirlo.
            </p>
          </div>
          <Link
            href={`/orders/${orderId}/payment`}
            className="inline-flex items-center justify-center shrink-0 rounded-xl bg-violet-800 hover:bg-violet-900 text-white px-4 py-2.5 text-xs font-bold uppercase tracking-wider transition shadow-sm"
          >
            Gestionar Crédito / Pago →
          </Link>
        </div>
      )}

      {/* Alerta Destacada de Incidencia en Despacho */}
      {shipment?.status === 'INCIDENT' && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 mb-6 text-xs text-rose-900 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider bg-rose-200 text-rose-900 px-2 py-0.5 rounded">
                Atención Requerida
              </span>
              <h3 className="font-bold text-sm text-rose-900">
                Incidencia reportada en la entrega de tu pedido
              </h3>
            </div>
            <p className="text-rose-700 leading-relaxed max-w-2xl">
              {shipment.metadata?.rejectionReason || 'El transportista reportó un inconveniente al procesar el despacho (ej. dirección fuera de cobertura). Nuestro equipo operativo ya fue notificado y gestionará una solución a la brevedad.'}
            </p>
          </div>
          <Link
            href={`/orders/${orderId}/tracking`}
            className="inline-flex items-center justify-center shrink-0 rounded-xl bg-rose-800 hover:bg-rose-900 text-white px-4 py-2.5 text-xs font-bold uppercase tracking-wider transition shadow-sm"
          >
            Ver Seguimiento en Vivo →
          </Link>
        </div>
      )}

      {/* Seccion Fiscal DTE (SAT Simulator) */}
      <InvoiceCard orderId={order.id} orderStatus={order.status} />

      {/* Pestanias y detalles de la orden */}
      <OrderDetailTabs order={order} />
    </div>
  );
}