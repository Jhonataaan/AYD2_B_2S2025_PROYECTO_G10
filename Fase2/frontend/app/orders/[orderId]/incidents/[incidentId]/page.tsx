'use client';

import React, { useEffect, useState, use } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession } from '@/app/features/auth';
import {
  fetchIncidentById,
  type IncidentDto,
  IncidentStatusBadge,
  IncidentTypeBadge,
} from '@/app/features/incidents';
import axios from 'axios';

interface PageProps {
  params: Promise<{ orderId: string; incidentId: string }>;
}

export default function ClientIncidentDetailPage({ params }: PageProps) {
  const resolvedParams = use(params);
  const { orderId, incidentId } = resolvedParams;

  const router = useRouter();
  const { isAuthenticated, isLoading: authLoading } = useSession();

  const [incident, setIncident] = useState<IncidentDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.push(`/login?redirect=/orders/${orderId}/incidents/${incidentId}`);
    }
  }, [authLoading, isAuthenticated, router, orderId, incidentId]);

  useEffect(() => {
    if (!isAuthenticated || !incidentId) return;

    let isMounted = true;
    setLoading(true);
    setError(null);

    fetchIncidentById(incidentId)
      .then((data) => {
        if (!isMounted) return;
        setIncident(data);
      })
      .catch((err) => {
        if (!isMounted) return;
        const msg = axios.isAxiosError(err)
          ? err.response?.data?.detail || err.response?.data?.message || err.message
          : (err as Error).message || 'Error al cargar la incidencia';
        setError(msg);
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [isAuthenticated, incidentId]);

  if (authLoading || loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-12">
        <div className="animate-pulse space-y-4">
          <div className="h-6 bg-slate-200 rounded w-1/4"></div>
          <div className="h-10 bg-slate-200 rounded w-1/2"></div>
          <div className="h-64 bg-slate-200 rounded-xl"></div>
        </div>
      </div>
    );
  }

  if (error || !incident) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-12">
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center max-w-lg mx-auto">
          <svg className="w-12 h-12 mx-auto text-amber-500 mb-3 stroke-current fill-none stroke-2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
          <h2 className="text-lg font-bold text-slate-900 mb-2">
            No se encontró la incidencia
          </h2>
          <p className="text-sm text-slate-600 mb-6">
            {error || 'La incidencia solicitada no existe o no tienes permisos para verla.'}
          </p>
          <Link
            href={`/orders/${orderId}`}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition"
          >
            Volver a la orden
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 py-8">
      {/* Breadcrumbs */}
      <div className="mb-4 flex items-center gap-2 text-xs text-slate-500">
        <Link href="/orders" className="hover:text-blue-600 transition">
          Mis pedidos
        </Link>
        <span>/</span>
        <Link href={`/orders/${orderId}`} className="hover:text-blue-600 transition">
          Orden {incident.orderNumber || orderId}
        </Link>
        <span>/</span>
        <span className="text-slate-800 font-semibold font-mono">
          {incident.incidentNumber}
        </span>
      </div>

      {/* Main Status Banner */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 mb-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-bold font-mono text-slate-900">
                {incident.incidentNumber}
              </h1>
              <IncidentStatusBadge status={incident.status} size="lg" />
              <IncidentTypeBadge type={incident.type} size="md" />
            </div>
            <p className="text-xs text-slate-500 mt-1.5">
              Registrada el{' '}
              {new Date(incident.createdAt).toLocaleString('es-GT', {
                dateStyle: 'long',
                timeStyle: 'short',
              })}{' '}
              • Orden vinculada:{' '}
              <Link
                href={`/orders/${incident.orderId}`}
                className="font-mono text-blue-600 font-bold hover:underline"
              >
                {incident.orderNumber || incident.orderId}
              </Link>
            </p>
          </div>

          {incident.refundAmount !== undefined && incident.refundAmount > 0 && (
            <div className="text-left sm:text-right border-t sm:border-t-0 pt-3 sm:pt-0 border-slate-100">
              <span className="block text-xs uppercase tracking-wide text-slate-400 font-medium">
                Monto de Reembolso
              </span>
              <span className="font-mono font-extrabold text-2xl text-emerald-600">
                {incident.refundAmountFormatted ||
                  `GTQ ${(incident.refundAmount / 100).toFixed(2)}`}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Timeline Steps Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 mb-6 shadow-sm">
        <h2 className="text-base font-bold text-slate-900 mb-4">
          Estado del Proceso
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {/* Step 1: Reported */}
          <div
            className={`border rounded-xl p-4 ${
              incident.status !== 'CANCELLED'
                ? 'border-blue-200 bg-blue-50/40 text-blue-900'
                : 'border-slate-200 bg-slate-50 text-slate-400'
            }`}
          >
            <div className="flex items-center gap-2 mb-1">
              <svg className="w-5 h-5 text-blue-600 stroke-current fill-none stroke-2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
              </svg>
              <h3 className="font-bold text-xs uppercase tracking-wide">1. Solicitud Recibida</h3>
            </div>
            <p className="text-xs text-slate-600">
              Registrada por el cliente y enviada a revisión técnica.
            </p>
          </div>

          {/* Step 2: Evaluation */}
          <div
            className={`border rounded-xl p-4 ${
              incident.status === 'APPROVED' ||
              incident.status === 'PROCESSED' ||
              incident.status === 'COMPENSATING_PENDING'
                ? 'border-emerald-200 bg-emerald-50/40 text-emerald-900'
                : incident.status === 'REJECTED'
                ? 'border-rose-200 bg-rose-50/40 text-rose-900'
                : 'border-slate-200 bg-slate-50 text-slate-500'
            }`}
          >
            <div className="flex items-center gap-2 mb-1">
              {incident.status === 'REJECTED' ? (
                <svg className="w-5 h-5 text-rose-600 stroke-current fill-none stroke-2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              ) : (
                <svg className="w-5 h-5 text-indigo-600 stroke-current fill-none stroke-2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 6l9-4 9 4v6c0 5.55-3.84 10.74-9 12-5.16-1.26-9-6.45-9-12V6z" />
                </svg>
              )}
              <h3 className="font-bold text-xs uppercase tracking-wide">
                2. {incident.status === 'REJECTED' ? 'Solicitud Rechazada' : 'Evaluación y Aprobación'}
              </h3>
            </div>
            <p className="text-xs text-slate-600">
              {incident.status === 'REJECTED'
                ? 'La solicitud no cumplió con las políticas de garantía.'
                : incident.status === 'APPROVED' ||
                  incident.status === 'PROCESSED' ||
                  incident.status === 'COMPENSATING_PENDING'
                ? 'Aprobada por el equipo de atención al cliente.'
                : 'En espera de revisión por el equipo de soporte.'}
            </p>
          </div>

          {/* Step 3: Compensation */}
          <div
            className={`border rounded-xl p-4 ${
              incident.status === 'PROCESSED'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-950 font-medium'
                : incident.status === 'COMPENSATING_PENDING'
                ? 'border-purple-300 bg-purple-50 text-purple-950'
                : 'border-slate-200 bg-slate-50 text-slate-400'
            }`}
          >
            <div className="flex items-center gap-2 mb-1">
              {incident.status === 'PROCESSED' ? (
                <svg className="w-5 h-5 text-emerald-600 stroke-current fill-none stroke-2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              ) : incident.status === 'COMPENSATING_PENDING' ? (
                <svg className="w-5 h-5 text-purple-600 stroke-current fill-none stroke-2 animate-spin" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              ) : (
                <svg className="w-5 h-5 text-slate-400 stroke-current fill-none stroke-2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 10h18M7 15h1m4 0h1m-7 4h12a2 2 0 002-2V7a2 2 0 00-2-2H6a2 2 0 00-2 2v10a2 2 0 002 2z" />
                </svg>
              )}
              <h3 className="font-bold text-xs uppercase tracking-wide">
                3. Liquidación y Cierre
              </h3>
            </div>
            <p className="text-xs text-slate-600">
              {incident.status === 'PROCESSED'
                ? 'Reembolso e inventario ejecutados con éxito.'
                : incident.status === 'COMPENSATING_PENDING'
                ? 'Compensación en trámite con la pasarela PayKlik.'
                : 'Pendiente de aprobación previa.'}
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
        {/* Detail info */}
        <div className="md:col-span-2 space-y-6">
          {/* Reason & notes card */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-slate-900">
              Detalle de la Solicitud
            </h2>

            <div>
              <span className="block text-xs font-semibold text-slate-500 uppercase mb-1">
                Motivo reportado
              </span>
              <div className="p-3.5 bg-slate-50 rounded-lg border border-slate-200 text-sm text-slate-800 whitespace-pre-wrap">
                {incident.reason}
              </div>
            </div>

            {incident.resolutionNotes && (
              <div>
                <span className="block text-xs font-semibold text-slate-500 uppercase mb-1">
                  Notas de resolución del agente
                </span>
                <div className="p-3.5 bg-blue-50/50 rounded-lg border border-blue-200 text-sm text-blue-950 whitespace-pre-wrap">
                  {incident.resolutionNotes}
                </div>
              </div>
            )}

            {incident.evidenceUrl && (
              <div>
                <span className="block text-xs font-semibold text-slate-500 uppercase mb-1">
                  Evidencia adjunta
                </span>
                <a
                  href={incident.evidenceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs text-blue-600 hover:text-blue-800 font-mono underline bg-blue-50 px-3 py-1.5 rounded-lg border border-blue-100"
                >
                  <svg className="w-3.5 h-3.5 stroke-current fill-none stroke-2" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                  </svg>
                  <span>Ver enlace de evidencia</span>
                  <span>↗</span>
                </a>
              </div>
            )}
          </div>

          {/* Items breakdown */}
          {incident.items && incident.items.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
              <h2 className="text-base font-bold text-slate-900 mb-3">
                Productos en la Incidencia ({incident.items.length})
              </h2>
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left text-sm text-slate-600">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Producto</th>
                      <th className="px-4 py-3">SKU</th>
                      <th className="px-4 py-3 text-center">Cantidad</th>
                      <th className="px-4 py-3 text-right">Precio Unitario</th>
                      <th className="px-4 py-3 text-right">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {incident.items.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50/50">
                        <td className="px-4 py-3.5 font-medium text-slate-900">
                          {item.productName}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs text-slate-500">
                          {item.skuCode}
                        </td>
                        <td className="px-4 py-3.5 text-center font-bold text-slate-900">
                          {item.quantity}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-slate-600">
                          {item.unitPriceFormatted || `GTQ ${(item.unitPrice / 100).toFixed(2)}`}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono font-bold text-slate-900">
                          {item.subtotalFormatted || `GTQ ${(item.subtotal / 100).toFixed(2)}`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  {incident.refundAmount !== undefined && (
                    <tfoot className="bg-slate-50/80 border-t border-slate-200">
                      <tr>
                        <td colSpan={4} className="px-4 py-3 font-semibold text-slate-900 text-right">
                          Total devolución:
                        </td>
                        <td className="px-4 py-3 font-mono font-bold text-base text-emerald-600 text-right">
                          {incident.refundAmountFormatted || `GTQ ${(incident.refundAmount / 100).toFixed(2)}`}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Sidebar References */}
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4 text-xs">
            <h3 className="font-bold text-slate-900 text-sm border-b border-slate-100 pb-2">
              Referencias y Compensación
            </h3>

            <div>
              <span className="block text-slate-400 font-medium uppercase">
                ID de Reembolso PayKlik
              </span>
              <span className="font-mono text-slate-700 font-semibold break-all">
                {incident.refundPaymentId || 'Pendiente de liquidación'}
              </span>
            </div>

            <div>
              <span className="block text-slate-400 font-medium uppercase">
                Movimiento de Inventario
              </span>
              <span className="font-mono text-slate-700 font-semibold break-all">
                {incident.inventoryMovementId || 'Pendiente de reingreso'}
              </span>
            </div>

            <div>
              <span className="block text-slate-400 font-medium uppercase">
                Última actualización
              </span>
              <span className="text-slate-700 font-medium">
                {new Date(incident.updatedAt).toLocaleString('es-GT', {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
              </span>
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 text-xs text-slate-600 space-y-2">
            <h4 className="font-bold text-slate-900">¿Tienes dudas con tu caso?</h4>
            <p>
              Nuestro equipo de soporte técnico y call center revisa las solicitudes en un plazo máximo de 24 horas hábiles.
            </p>
            <Link
              href={`/orders/${orderId}`}
              className="inline-block font-semibold text-blue-600 hover:text-blue-800 pt-1"
            >
              ← Volver al pedido
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
