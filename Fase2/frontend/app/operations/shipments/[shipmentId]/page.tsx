'use client';

import React, { useEffect, useState, useCallback, use } from 'react';
import Link from 'next/link';
import { apiClient } from '@/app/shared/http/api-client';
import { RoleGuard } from '@/app/features/auth';
import type { ShipmentDetailDto, ShipmentStatus } from '../types';

interface PageProps {
  params: Promise<{ shipmentId: string }>;
}

const STATUS_BADGES: Record<ShipmentStatus, { label: string; bg: string; text: string; border: string }> = {
  GUIDE_PENDING: { label: 'Guía Pendiente', bg: 'bg-amber-50', text: 'text-amber-800', border: 'border-amber-200' },
  PREPARING: { label: 'En Preparación', bg: 'bg-blue-50', text: 'text-blue-800', border: 'border-blue-200' },
  IN_TRANSIT: { label: 'En Tránsito', bg: 'bg-purple-50', text: 'text-purple-800', border: 'border-purple-200' },
  DELIVERED: { label: 'Entregado', bg: 'bg-emerald-50', text: 'text-emerald-800', border: 'border-emerald-200' },
  INCIDENT: { label: 'Incidencia', bg: 'bg-rose-50', text: 'text-rose-800', border: 'border-rose-200' },
};

export default function ShipmentDetailPage({ params }: PageProps) {
  const resolvedParams = use(params);
  const shipmentId = resolvedParams.shipmentId;

  const [shipment, setShipment] = useState<ShipmentDetailDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [isRetrying, setIsRetrying] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const fetchShipment = useCallback(async () => {
    try {
      setLoading(true);
      const res = await apiClient.get<ShipmentDetailDto>(`/shipments/${shipmentId}`);
      setShipment(res.data);
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err.response?.data?.message || 'Error al cargar el detalle del despacho.',
      });
    } finally {
      setLoading(false);
    }
  }, [shipmentId]);

  useEffect(() => {
    fetchShipment();
  }, [fetchShipment]);

  const handleRetryDispatch = async () => {
    if (!confirm('¿Deseas reencolar el despacho para reintentar la emisión de la guía con LogiExpress?')) {
      return;
    }

    try {
      setIsRetrying(true);
      setFeedback(null);
      await apiClient.post(`/shipments/${shipmentId}/retry`, {});
      setFeedback({
        type: 'success',
        message: 'Reintento de despacho encolado exitosamente en el Outbox.',
      });
      await fetchShipment();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err.response?.data?.message || 'Error al reintentar el despacho.',
      });
    } finally {
      setIsRetrying(false);
    }
  };

  if (loading && !shipment) {
    return (
      <RoleGuard allowedRoles={['LOGISTICS', 'ADMIN']}>
        <div className="mx-auto max-w-5xl space-y-6 py-10 px-4">
          <div className="h-6 w-48 animate-pulse rounded bg-slate-200" />
          <div className="h-96 rounded-3xl bg-slate-100 animate-pulse" />
        </div>
      </RoleGuard>
    );
  }

  if (!shipment) {
    return (
      <RoleGuard allowedRoles={['LOGISTICS', 'ADMIN']}>
        <div className="mx-auto max-w-3xl py-12 px-4 text-center space-y-4">
          <h2 className="text-xl font-bold text-slate-800">Despacho no encontrado</h2>
          <Link
            href="/operations/shipments"
            className="inline-flex rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white"
          >
            Volver a la Bandeja
          </Link>
        </div>
      </RoleGuard>
    );
  }

  const badge = STATUS_BADGES[shipment.status] || {
    label: shipment.status,
    bg: 'bg-slate-100',
    text: 'text-slate-700',
    border: 'border-slate-200',
  };

  const originAudit = shipment.metadata?.originResolutionAudit || {};
  const lastError = shipment.metadata?.lastDispatchError || shipment.metadata?.rejectionReason;
  const canRetry = shipment.status === 'GUIDE_PENDING' || shipment.status === 'INCIDENT';

  return (
    <RoleGuard allowedRoles={['LOGISTICS', 'ADMIN']}>
      <div className="mx-auto max-w-5xl space-y-8 pb-16 pt-4 px-4 sm:px-6">
        {/* Navegación */}
        <nav aria-label="Ruta de navegación" className="flex items-center gap-2 text-xs text-slate-500">
          <Link href="/operations" className="hover:text-slate-900 transition">
            Operaciones
          </Link>
          <span>/</span>
          <Link href="/operations/shipments" className="hover:text-slate-900 transition">
            Despachos
          </Link>
          <span>/</span>
          <span className="font-semibold text-slate-900">Shipment #{shipment.id.substring(0, 8)}</span>
        </nav>

        {/* Encabezado */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-6">
          <div className="space-y-1">
            <div className="flex items-center gap-3">
              <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-0.5 text-xs font-bold ${badge.bg} ${badge.text} ${badge.border}`}>
                <span className="h-1.5 w-1.5 rounded-full bg-current" />
                <span>{badge.label}</span>
              </span>
              <span className="text-xs text-slate-400 font-mono">
                ID: {shipment.id}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900">
              Despacho de Orden #{shipment.orderId.substring(0, 8)}
            </h1>
            <p className="text-xs text-slate-500">
              Registrado el {new Date(shipment.createdAt).toLocaleString('es-GT')} • Última actualización:{' '}
              {new Date(shipment.updatedAt).toLocaleString('es-GT')}
            </p>
          </div>

          <div className="flex items-center gap-3">
            {canRetry && (
              <button
                type="button"
                onClick={handleRetryDispatch}
                disabled={isRetrying}
                className="rounded-xl bg-rose-700 px-4 py-2 text-xs font-bold uppercase tracking-wider text-white hover:bg-rose-800 transition disabled:opacity-50 shadow-sm"
              >
                {isRetrying ? 'Reintentando...' : 'Reintentar Despacho (Outbox)'}
              </button>
            )}

            <button
              type="button"
              onClick={fetchShipment}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 transition shadow-sm"
            >
              Refrescar
            </button>
          </div>
        </div>

        {/* Notificación de feedback */}
        {feedback && (
          <div
            className={`p-4 rounded-2xl text-xs font-semibold border ${
              feedback.type === 'success'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-rose-50 text-rose-800 border-rose-200'
            }`}
          >
            {feedback.message}
          </div>
        )}

        {/* Banner de error o rechazo previo */}
        {lastError && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-xs text-rose-800 flex items-start gap-3 shadow-sm">
            <span className="text-xs font-black uppercase tracking-wider bg-rose-200 text-rose-900 px-2 py-0.5 rounded mt-0.5">Alerta</span>
            <div className="space-y-1">
              <h4 className="font-bold text-sm text-rose-900">Detalle de Incidencia / Error Reportado</h4>
              <p className="text-rose-700">{lastError}</p>
              <p className="text-[11px] text-rose-500 font-mono mt-1">
                Puedes reintentar el despacho para generar una nueva llamada al proveedor mediante Outbox.
              </p>
            </div>
          </div>
        )}

        {/* Ficha Resumen */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Card Origen y Transporte */}
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100 pb-2">
              Logística y Transporte
            </h3>
            <div className="space-y-3 text-xs">
              <div>
                <span className="text-slate-400 block font-medium">Método de Despacho</span>
                <span className="font-bold text-slate-800 text-sm">
                  {shipment.method === 'PICKUP' ? 'Recogida en Tienda Física' : 'Envío a Domicilio'}
                </span>
              </div>

              <div>
                <span className="text-slate-400 block font-medium">Ubicación de Origen</span>
                <span className="font-bold text-slate-800">
                  {shipment.originLocationName || shipment.originLocationId}
                </span>
                <span className="text-[10px] text-slate-400 font-mono block">
                  Código: {shipment.originLocationId}
                </span>
              </div>

              <div>
                <span className="text-slate-400 block font-medium">Número de Guía (Tracking)</span>
                <span className="font-mono font-black text-slate-900 text-sm bg-slate-100 px-2.5 py-1 rounded-lg inline-block mt-0.5">
                  {shipment.trackingNumber || 'PENDIENTE'}
                </span>
              </div>

              {shipment.externalShipmentId && (
                <div>
                  <span className="text-slate-400 block font-medium">ID Externo LogiExpress</span>
                  <span className="font-mono text-slate-700">{shipment.externalShipmentId}</span>
                </div>
              )}
            </div>
          </div>

          {/* Card Destino y Contacto */}
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100 pb-2">
              Destinatario y Entrega
            </h3>
            <div className="space-y-3 text-xs">
              <div>
                <span className="text-slate-400 block font-medium">Nombre de Contacto</span>
                <span className="font-bold text-slate-800">{shipment.recipientName}</span>
              </div>

              <div>
                <span className="text-slate-400 block font-medium">Teléfono</span>
                <span className="font-mono text-slate-800">{shipment.phone}</span>
              </div>

              <div>
                <span className="text-slate-400 block font-medium">Dirección de Entrega</span>
                <p className="font-semibold text-slate-800 mt-0.5">{shipment.shippingAddress}</p>
              </div>

              <div>
                <span className="text-slate-400 block font-medium">Referencia de Orden</span>
                <Link
                  href={`/orders/${shipment.orderId}`}
                  className="font-mono text-blue-600 hover:text-blue-800 font-bold"
                >
                  Ver Orden #{shipment.orderId.substring(0, 8)} →
                </Link>
              </div>
            </div>
          </div>

          {/* Card Auditoría de la Regla de Origen */}
          <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100 pb-2">
              Auditoría Regla de Origen
            </h3>
            <div className="space-y-3 text-xs">
              <div>
                <span className="text-slate-400 block font-medium">Criterio de Decisión</span>
                <p className="text-slate-700 font-medium mt-0.5">
                  {originAudit.decisionReason || 'Determinista por inventario y método.'}
                </p>
              </div>

              <div>
                <span className="text-slate-400 block font-medium">Política de Envío Dividido</span>
                <p className="text-slate-700 font-medium mt-0.5">
                  {originAudit.splitShipmentPolicy || 'Consolidado sin división.'}
                </p>
              </div>

              {originAudit.evaluatedCandidates && originAudit.evaluatedCandidates.length > 0 && (
                <div>
                  <span className="text-slate-400 block font-medium">Ubicaciones Evaluadas</span>
                  <div className="mt-1 space-y-1">
                    {originAudit.evaluatedCandidates.slice(0, 3).map((c: any) => (
                      <div key={c.locationId} className="flex justify-between text-[11px] font-mono">
                        <span className="text-slate-600">{c.locationId} ({c.locationType})</span>
                        <span className="font-bold text-slate-800">{c.score} pts</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Tabla de Artículos a Despachar */}
        <div className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-700">
              Artículos Empacados ({shipment.items.length})
            </h3>
            <span className="text-xs font-semibold text-slate-500 font-mono">
              Total unidades: {shipment.totalItems}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-400 font-semibold uppercase text-[10px]">
                  <th className="py-2.5">Código SKU</th>
                  <th className="py-2.5">SKU UUID</th>
                  <th className="py-2.5 text-right">Cantidad Solicitada</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {shipment.items.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/50">
                    <td className="py-3 font-mono font-bold text-slate-900">{item.skuCode}</td>
                    <td className="py-3 font-mono text-slate-500 text-[11px]">{item.skuId}</td>
                    <td className="py-3 font-bold text-slate-800 text-right">{item.quantity} unidades</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Línea Temporal de Rastreo */}
        <div className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-6">
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-700">
              Línea Temporal de Eventos de Despacho y Webhooks
            </h3>
            <span className="text-xs text-slate-400 font-mono">
              {shipment.trackingEvents.length} eventos registrados
            </span>
          </div>

          <div className="relative pl-6 space-y-6 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
            {shipment.trackingEvents.map((evt, idx) => {
              const isLatest = idx === shipment.trackingEvents.length - 1;

              return (
                <div key={evt.id || evt.eventId} className="relative space-y-1">
                  <div
                    className={`absolute -left-6 top-1.5 h-3.5 w-3.5 rounded-full border-2 bg-white ${
                      isLatest ? 'border-blue-600 bg-blue-600' : 'border-slate-300'
                    }`}
                  />

                  <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
                    <div className="space-y-0.5">
                      <span className={`text-xs font-bold ${isLatest ? 'text-blue-700' : 'text-slate-800'}`}>
                        {evt.description}
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono block">
                        EventId: {evt.eventId} • Estado: {evt.status}
                      </span>
                    </div>

                    <span className="text-[11px] font-mono text-slate-400 shrink-0">
                      {new Date(evt.timestamp).toLocaleString('es-GT', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </span>
                  </div>

                  {evt.location && (
                    <p className="text-[11px] text-slate-500 flex items-center gap-1 font-medium">
                      <span>Ubicación: {evt.location}</span>
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </RoleGuard>
  );
}
