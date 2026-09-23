'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { apiClient } from '@/app/shared/http/api-client';
import type { ShipmentDetailDto } from '../operations/shipments/types';

interface OrderShipmentTabProps {
  orderId: string;
}

const STATUS_LABELS: Record<string, { label: string; bg: string; text: string }> = {
  GUIDE_PENDING: { label: 'Emisión de Guía Pendiente', bg: 'bg-amber-50 border-amber-200', text: 'text-amber-800' },
  PREPARING: { label: 'En Preparación / Empaque', bg: 'bg-blue-50 border-blue-200', text: 'text-blue-800' },
  IN_TRANSIT: { label: 'En Tránsito con LogiExpress', bg: 'bg-purple-50 border-purple-200', text: 'text-purple-800' },
  DELIVERED: { label: 'Entregado', bg: 'bg-emerald-50 border-emerald-200', text: 'text-emerald-800' },
  INCIDENT: { label: 'Incidencia en Entrega', bg: 'bg-rose-50 border-rose-200', text: 'text-rose-800' },
};

export function OrderShipmentTab({ orderId }: OrderShipmentTabProps) {
  const [shipment, setShipment] = useState<ShipmentDetailDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    setLoading(true);
    setError(null);

    apiClient
      .get<ShipmentDetailDto>(`/shipments/order/${orderId}`)
      .then((res) => {
        if (isMounted) {
          setShipment(res.data);
        }
      })
      .catch((err) => {
        if (isMounted) {
          if (err.response?.status === 404) {
            setShipment(null);
          } else {
            setError(err.response?.data?.message || 'No fue posible consultar el envío.');
          }
        }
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
      <div className="p-6 space-y-4 animate-pulse">
        <div className="h-5 w-48 bg-slate-200 rounded" />
        <div className="h-24 bg-slate-100 rounded-xl" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-4 rounded-xl border border-rose-200 bg-rose-50 text-xs text-rose-700">
        {error}
      </div>
    );
  }

  if (!shipment) {
    return (
      <div className="p-8 text-center space-y-3 rounded-2xl border border-slate-200 bg-slate-50/50">
        <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100 text-amber-800 text-xs font-black uppercase tracking-wider">
          INFO
        </div>
        <h4 className="text-sm font-bold text-slate-900">Despacho en Espera</h4>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          El envío se programará automáticamente una vez que el pago haya sido aprobado y la factura fiscal haya sido certificada por SAT.
        </p>
      </div>
    );
  }

  const badge = STATUS_LABELS[shipment.status] || {
    label: shipment.status,
    bg: 'bg-slate-100 border-slate-200',
    text: 'text-slate-700',
  };

  return (
    <div className="space-y-6">
      {/* Resumen de Despacho */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
              Operador Logístico
            </span>
            <span className="text-base font-black text-slate-900">
              {shipment.method === 'PICKUP' ? 'Recogida en Tienda Física' : 'LogiExpress Courier'}
            </span>
          </div>

          <div className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-bold ${badge.bg} ${badge.text}`}>
            <span className="h-2 w-2 rounded-full bg-current animate-pulse" />
            <span>{badge.label}</span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div>
            <span className="text-slate-400 block font-medium">Número de Guía</span>
            <span className="font-mono font-bold text-slate-800 text-sm">
              {shipment.trackingNumber || 'En asignación...'}
            </span>
          </div>

          <div>
            <span className="text-slate-400 block font-medium">Ubicación Origen</span>
            <span className="font-semibold text-slate-800">
              {shipment.originLocationName || shipment.originLocationId}
            </span>
          </div>

          <div>
            <span className="text-slate-400 block font-medium">Destino</span>
            <span className="font-semibold text-slate-800 truncate block">
              {shipment.shippingAddress}
            </span>
          </div>
        </div>

        {/* Último evento registrado */}
        {shipment.trackingEvents && shipment.trackingEvents.length > 0 && (
          <div className="rounded-xl bg-slate-50 p-3.5 border border-slate-100 text-xs flex items-start gap-3">
            <span className="text-blue-600 font-bold text-[10px] uppercase tracking-wider mt-0.5 bg-blue-100 px-2 py-0.5 rounded">Nota</span>
            <div>
              <p className="font-semibold text-slate-900">
                {shipment.trackingEvents[shipment.trackingEvents.length - 1].description}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {new Date(
                  shipment.trackingEvents[shipment.trackingEvents.length - 1].timestamp,
                ).toLocaleString('es-GT')}
              </p>
            </div>
          </div>
        )}

        <div className="pt-2 flex justify-end">
          <Link
            href={`/orders/${orderId}/tracking`}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800 transition shadow-sm"
          >
            <span>Ver Seguimiento en Vivo y Línea de Tiempo</span>
            <span>→</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
