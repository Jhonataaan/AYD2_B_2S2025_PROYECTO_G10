'use client';

import React, { useEffect, useState, useCallback, use } from 'react';
import Link from 'next/link';
import { apiClient } from '@/app/shared/http/api-client';
import { useSession } from '@/app/features/auth';
import type { ShipmentDetailDto, ShipmentStatus } from '@/app/operations/shipments/types';

interface PageProps {
  params: Promise<{ orderId: string }>;
}

const STEPS: Array<{ key: ShipmentStatus; label: string; stepNumber: number }> = [
  { key: 'GUIDE_PENDING', label: 'Orden Confirmada', stepNumber: 1 },
  { key: 'PREPARING', label: 'En Preparación', stepNumber: 2 },
  { key: 'IN_TRANSIT', label: 'En Tránsito', stepNumber: 3 },
  { key: 'DELIVERED', label: 'Entregado', stepNumber: 4 },
];

function getStepProgress(status: ShipmentStatus): number {
  switch (status) {
    case 'GUIDE_PENDING':
      return 1;
    case 'PREPARING':
      return 2;
    case 'IN_TRANSIT':
      return 3;
    case 'DELIVERED':
      return 4;
    case 'INCIDENT':
      return 2;
    default:
      return 1;
  }
}

export default function OrderTrackingPage({ params }: PageProps) {
  const resolvedParams = use(params);
  const orderId = resolvedParams.orderId;
  const { isAuthenticated, isLoading: authLoading } = useSession();

  const [shipment, setShipment] = useState<ShipmentDetailDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);

  const fetchTracking = useCallback(async () => {
    try {
      setError(null);
      const res = await apiClient.get<ShipmentDetailDto>(`/shipments/order/${orderId}`);
      setShipment(res.data);
    } catch (err: any) {
      if (err.response?.status === 404) {
        setError('Aún no se ha generado una guía o despacho para esta orden.');
      } else if (err.response?.status === 403) {
        setError('No tienes permiso para consultar el seguimiento de esta orden.');
      } else {
        setError(err.response?.data?.message || 'Error al obtener la información de seguimiento.');
      }
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    fetchTracking();
  }, [fetchTracking]);

  // Polling controlado si el envío está en tránsito o preparación
  useEffect(() => {
    if (!autoRefresh || !shipment || shipment.status === 'DELIVERED') return;

    const interval = setInterval(() => {
      fetchTracking();
    }, 8000);

    return () => clearInterval(interval);
  }, [autoRefresh, shipment, fetchTracking]);

  const copyTracking = () => {
    if (shipment?.trackingNumber) {
      navigator.clipboard.writeText(shipment.trackingNumber);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="mx-auto max-w-4xl space-y-6 py-10 px-4">
        <div className="h-6 w-48 animate-pulse rounded bg-slate-200" />
        <div className="h-80 rounded-3xl bg-slate-100 animate-pulse" />
      </div>
    );
  }

  if (error || !shipment) {
    return (
      <div className="mx-auto max-w-3xl space-y-6 py-12 px-4">
        <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center space-y-4 shadow-sm">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-800 text-xs font-black uppercase tracking-wider">
            INFO
          </div>
          <h2 className="text-xl font-bold text-slate-900">Seguimiento no disponible</h2>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {error || 'No se encontró información de despacho para esta orden.'}
          </p>
          <div className="pt-2">
            <Link
              href={`/orders/${orderId}`}
              className="inline-flex items-center rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-slate-800 transition shadow-sm"
            >
              Volver a la Orden
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const currentStep = getStepProgress(shipment.status);
  const isIncident = shipment.status === 'INCIDENT';

  return (
    <div className="mx-auto max-w-4xl space-y-8 pb-16 pt-4 px-4 sm:px-6">
      {/* Navegación */}
      <nav aria-label="Ruta de navegación" className="flex items-center gap-2 text-xs text-slate-500">
        <Link href="/orders" className="hover:text-slate-900 transition">
          Mis Órdenes
        </Link>
        <span>/</span>
        <Link href={`/orders/${orderId}`} className="hover:text-slate-900 transition">
          Orden {orderId.substring(0, 8)}...
        </Link>
        <span>/</span>
        <span className="font-semibold text-slate-900">Seguimiento y Rastreo</span>
      </nav>

      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-6">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 rounded-full bg-blue-50 border border-blue-200 px-3 py-1 text-xs font-semibold text-blue-700">
            <span className="h-2 w-2 rounded-full bg-blue-600 animate-pulse" />
            <span>Rastreo Oficial SGO • {shipment.method === 'PICKUP' ? 'Recogida en Tienda' : 'LogiExpress'}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900">
            Seguimiento de Entrega
          </h1>
          <p className="text-xs sm:text-sm text-slate-500">
            Orden #{orderId} • Destinatario: <span className="font-semibold text-slate-800">{shipment.recipientName}</span>
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setAutoRefresh(!autoRefresh)}
            className={`text-xs px-3 py-1.5 rounded-lg border font-semibold transition ${
              autoRefresh
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-slate-100 text-slate-600 border-slate-200'
            }`}
          >
            {autoRefresh ? '● Polling en vivo activo' : '○ Polling pausado'}
          </button>
          <button
            type="button"
            onClick={() => fetchTracking()}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 transition shadow-sm"
          >
            Actualizar
          </button>
        </div>
      </div>

      {/* Alerta de Incidencia */}
      {isIncident && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-xs text-rose-800 flex items-start gap-3 shadow-sm">
          <span className="text-xs font-black uppercase tracking-wider bg-rose-200 text-rose-900 px-2 py-0.5 rounded mt-0.5">Alerta</span>
          <div className="space-y-1">
            <h4 className="font-bold text-sm text-rose-900">Incidencia reportada en la entrega</h4>
            <p className="text-rose-700">
              El transportista reportó un inconveniente al procesar o entregar el paquete. Nuestro equipo operativo de logística ya está al tanto y reintentará el despacho a la brevedad.
            </p>
          </div>
        </div>
      )}

      {/* Stepper / Barra de Progreso */}
      <div className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 relative">
          {STEPS.map((step, idx) => {
            const stepNum = idx + 1;
            const isCompleted = currentStep >= stepNum;
            const isCurrent = currentStep === stepNum;

            return (
              <div key={step.key} className="flex flex-col items-center text-center space-y-2 relative z-10">
                <div
                  className={`flex h-12 w-12 items-center justify-center rounded-2xl text-lg font-bold transition-all shadow-sm ${
                    isCompleted
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-400 border border-slate-200'
                  }`}
                >
                  {isCompleted && stepNum < 4 ? '✓' : step.stepNumber}
                </div>
                <div>
                  <p className={`text-xs font-bold ${isCurrent ? 'text-blue-600' : isCompleted ? 'text-slate-900' : 'text-slate-400'}`}>
                    {step.label}
                  </p>
                  <span className="text-[10px] text-slate-400 font-mono">
                    {stepNum === 1
                      ? 'Confirmado'
                      : stepNum === 2
                      ? 'Centro Distribución'
                      : stepNum === 3
                      ? 'Camión de reparto'
                      : 'Entregado'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Tarjeta de Detalles del Despacho */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="md:col-span-1 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
          <h3 className="text-sm font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100 pb-3">
            Ficha de Envío
          </h3>

          <div className="space-y-4 text-xs">
            <div>
              <span className="text-slate-400 block font-medium">Número de Guía</span>
              <div className="flex items-center gap-2 mt-1">
                <span className="font-mono text-sm font-black text-slate-900 bg-slate-100 px-2.5 py-1 rounded-lg">
                  {shipment.trackingNumber || 'PENDIENTE'}
                </span>
                {shipment.trackingNumber && (
                  <button
                    type="button"
                    onClick={copyTracking}
                    className="text-[11px] font-semibold text-blue-600 hover:text-blue-800"
                  >
                    {copied ? '¡Copiado!' : 'Copiar'}
                  </button>
                )}
              </div>
            </div>

            <div>
              <span className="text-slate-400 block font-medium">Método de Despacho</span>
              <span className="font-bold text-slate-800">
                {shipment.method === 'PICKUP' ? 'Recogida en Tienda Física' : 'Envío a Domicilio (LogiExpress)'}
              </span>
            </div>

            <div>
              <span className="text-slate-400 block font-medium">Ubicación de Origen</span>
              <span className="font-semibold text-slate-800">
                {shipment.originLocationName || shipment.originLocationId}
              </span>
            </div>

            <div>
              <span className="text-slate-400 block font-medium">Dirección de Entrega</span>
              <p className="font-semibold text-slate-800 mt-0.5">
                {shipment.shippingAddress}
              </p>
            </div>

            <div>
              <span className="text-slate-400 block font-medium">Contacto</span>
              <span className="font-semibold text-slate-800">
                {shipment.recipientName} ({shipment.phone})
              </span>
            </div>
          </div>
        </div>

        {/* Línea Temporal de Eventos */}
        <div className="md:col-span-2 rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-6">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-400">
              Línea Temporal de Rastreo
            </h3>
            <span className="text-xs text-slate-400 font-mono">
              {shipment.trackingEvents.length} {shipment.trackingEvents.length === 1 ? 'evento' : 'eventos'}
            </span>
          </div>

          <div className="relative pl-6 space-y-6 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
            {shipment.trackingEvents.map((evt, idx) => {
              const isLatest = idx === shipment.trackingEvents.length - 1;

              return (
                <div key={evt.id || evt.eventId} className="relative space-y-1">
                  {/* Punto en la línea de tiempo */}
                  <div
                    className={`absolute -left-6 top-1.5 h-3.5 w-3.5 rounded-full border-2 bg-white ${
                      isLatest
                        ? 'border-blue-600 bg-blue-600 shadow-sm'
                        : 'border-slate-300'
                    }`}
                  />

                  <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
                    <span className={`text-xs font-bold ${isLatest ? 'text-blue-700' : 'text-slate-800'}`}>
                      {evt.description}
                    </span>
                    <span className="text-[11px] font-mono text-slate-400 shrink-0">
                      {new Date(evt.timestamp).toLocaleString('es-GT', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>

                  {evt.location && (
                    <p className="text-[11px] text-slate-500 flex items-center gap-1 font-medium">
                      <span className="font-semibold text-slate-400">Ubicación:</span>
                      <span>{evt.location}</span>
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
