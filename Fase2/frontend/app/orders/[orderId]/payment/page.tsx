'use client';

import React, { useEffect, useState, use } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { OrderDto } from '../../types';
import { useSession } from '../../../features/auth';
import { apiClient } from '@/app/shared/http/api-client';
import axios from 'axios';

interface PageProps {
  params: Promise<{ orderId: string }>;
}

export default function OrderPaymentPlaceholderPage({ params }: PageProps) {
  const resolvedParams = use(params);
  const orderId = resolvedParams.orderId;

  const router = useRouter();
  const { isAuthenticated, isLoading: authLoading } = useSession();

  const [order, setOrder] = useState<OrderDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.push(`/login?redirect=/orders/${orderId}/payment`);
    }
  }, [authLoading, isAuthenticated, router, orderId]);

  useEffect(() => {
    if (!isAuthenticated || !orderId) return;

    let isMounted = true;

    apiClient
      .get<OrderDto>(`/orders/${encodeURIComponent(orderId)}`)
      .then((res) => {
        if (!isMounted) return;
        setOrder(res.data);
      })
      .catch((err) => {
        if (!isMounted) return;
        const msg = axios.isAxiosError(err)
          ? err.response?.data?.detail || err.response?.data?.message || err.message
          : (err as Error).message || 'Error al cargar los datos de la orden.';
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
      <div className="mx-auto max-w-2xl space-y-6 py-12">
        <div className="h-6 w-48 animate-pulse rounded bg-slate-200" />
        <div className="h-64 rounded-3xl bg-slate-200 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-8 pb-16 pt-6">
      {/* Mensaje de estado superior */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-6 sm:p-8 shadow-sm space-y-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-200 font-bold">
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-900">
              Orden Creada y Reservada con Éxito
            </h1>
            <p className="text-xs text-slate-500">
              Tu pedido ha sido registrado en el sistema y tu inventario se encuentra protegido.
            </p>
          </div>
        </div>

        {order && (
          <div className="rounded-2xl bg-slate-50 border border-slate-100 p-4 space-y-3 text-xs">
            <div className="flex justify-between items-center border-b border-slate-200 pb-2">
              <span className="text-slate-500">Número de Pedido:</span>
              <span className="font-mono font-bold text-slate-900">{order.orderNumber}</span>
            </div>
            <div className="flex justify-between items-center border-b border-slate-200 pb-2">
              <span className="text-slate-500">Estado Actual:</span>
              <span className="rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 font-bold text-amber-800 text-[11px]">
                PENDING_PAYMENT (Pendiente de Pago)
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-500">Total a Liquidar:</span>
              <span className="text-base font-black text-slate-900">
                {order.totalFormatted || `${order.total.currency} ${(order.total.amountMinor / 100).toFixed(2)}`}
              </span>
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700">
            {error}
          </div>
        )}

        {/* Tarjeta de Hand-off para pasarela de pagos */}
        <div className="rounded-2xl border border-blue-200 bg-blue-50/60 p-4 text-xs text-blue-900 space-y-2">
          <div className="font-bold flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-blue-600 animate-pulse" />
            <span>Pasarela de Pago PayKlik (Módulo en Desarrollo)</span>
          </div>
          <p className="text-blue-700 leading-relaxed">
            Esta pantalla representa el punto de orquestación donde la orden queda formalmente creada con su método de entrega y reserva asociada, lista para la integración con el procesador PayKlik.
          </p>
        </div>

        {/* Botones de acción */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
          <Link
            href="/products"
            className="w-full sm:w-auto text-center rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition shadow-sm"
          >
            Seguir Explorando
          </Link>

          <Link
            href={`/orders/${orderId}`}
            className="w-full sm:w-auto text-center rounded-xl bg-slate-900 px-6 py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-slate-800 transition shadow-sm"
          >
            Ver Seguimiento de Orden
          </Link>
        </div>
      </div>
    </div>
  );
}
