'use client';

import React, { useEffect, useState, use } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import axios from 'axios';
import { RoleGuard, useSession } from '@/app/features/auth';
import {
  approveIncident,
  fetchIncidentById,
  processIncident,
  rejectIncident,
  type IncidentDto,
  IncidentStatusBadge,
  IncidentTypeBadge,
} from '@/app/features/incidents';

interface PageProps {
  params: Promise<{ incidentId: string }>;
}

export default function SupportIncidentDetailPage({ params }: PageProps) {
  return (
    <RoleGuard allowedRoles={['CALL_CENTER', 'ADMIN']}>
      <SupportIncidentDetailScreen params={params} />
    </RoleGuard>
  );
}

function SupportIncidentDetailScreen({ params }: PageProps) {
  const resolvedParams = use(params);
  const incidentId = resolvedParams.incidentId;

  const router = useRouter();
  const { user } = useSession();

  const [incident, setIncident] = useState<IncidentDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Action states
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Approve modal/inputs
  const [approveNotes, setApproveNotes] = useState('');
  const [showApproveModal, setShowApproveModal] = useState(false);

  // Reject modal/inputs
  const [rejectReason, setRejectReason] = useState('');
  const [showRejectModal, setShowRejectModal] = useState(false);

  // Process modal/inputs
  const [processNotes, setProcessNotes] = useState('');
  const [showProcessModal, setShowProcessModal] = useState(false);

  const loadIncident = async () => {
    if (!incidentId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchIncidentById(incidentId);
      setIncident(data);
    } catch (err) {
      const msg = axios.isAxiosError(err)
        ? err.response?.data?.detail || err.response?.data?.message || err.message
        : (err as Error).message || 'Error al cargar la incidencia';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadIncident();
  }, [incidentId]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleApprove = async () => {
    if (!incident) return;
    setActionLoading(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      const updated = await approveIncident(incident.id, {
        notes: approveNotes.trim() || undefined,
      });
      setIncident(updated);
      setShowApproveModal(false);
      setActionSuccess('La incidencia fue APROBADA exitosamente.');
    } catch (err) {
      const msg = axios.isAxiosError(err)
        ? err.response?.data?.detail || err.response?.data?.message || err.message
        : (err as Error).message || 'Error al aprobar la incidencia';
      setActionError(msg);
    } finally {
      setActionLoading(false);
    }
  };

  const handleReject = async () => {
    if (!incident) return;
    if (!rejectReason.trim()) {
      setActionError('Debes indicar un motivo para el rechazo.');
      return;
    }
    setActionLoading(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      const updated = await rejectIncident(incident.id, {
        reason: rejectReason.trim(),
      });
      setIncident(updated);
      setShowRejectModal(false);
      setActionSuccess('La incidencia fue RECHAZADA.');
    } catch (err) {
      const msg = axios.isAxiosError(err)
        ? err.response?.data?.detail || err.response?.data?.message || err.message
        : (err as Error).message || 'Error al rechazar la incidencia';
      setActionError(msg);
    } finally {
      setActionLoading(false);
    }
  };

  const handleProcess = async () => {
    if (!incident) return;
    setActionLoading(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      const idempotencyKey =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `proc-${Date.now()}`;

      const updated = await processIncident(
        incident.id,
        { notes: processNotes.trim() || undefined },
        idempotencyKey,
      );
      setIncident(updated);
      setShowProcessModal(false);
      if (updated.status === 'PROCESSED') {
        setActionSuccess('Compensación procesada: Reembolso emitido e inventario reingresado.');
      } else if (updated.status === 'COMPENSATING_PENDING') {
        setActionError(
          'La compensación quedó en estado PENDIENTE. Verifique la conexión con PayKlik / Inventario y reintente.',
        );
      }
    } catch (err) {
      const msg = axios.isAxiosError(err)
        ? err.response?.data?.detail || err.response?.data?.message || err.message
        : (err as Error).message || 'Error al procesar la compensación de la incidencia';
      setActionError(msg);
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto px-4 py-12">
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
            Incidencia no disponible
          </h2>
          <p className="text-sm text-slate-600 mb-6">
            {error || 'No se pudo cargar la información de la incidencia.'}
          </p>
          <Link
            href="/support/incidents"
            className="px-4 py-2 text-xs font-semibold text-white bg-purple-600 hover:bg-purple-700 rounded-lg transition"
          >
            Volver a listado de incidencias
          </Link>
        </div>
      </div>
    );
  }

  const canApproveOrReject = incident.status === 'REPORTED';
  const canProcess =
    incident.status === 'APPROVED' || incident.status === 'COMPENSATING_PENDING';

  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      {/* Breadcrumb & Navigation */}
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <Link href="/support/incidents" className="hover:text-purple-600 transition">
            Mesa de Ayuda / Incidencias
          </Link>
          <span>/</span>
          <span className="text-slate-900 font-semibold font-mono">
            {incident.incidentNumber}
          </span>
        </div>

        <Link
          href={`/support/orders/${incident.orderId}`}
          className="text-xs font-semibold text-blue-600 hover:text-blue-800 bg-blue-50 px-3 py-1.5 rounded-lg border border-blue-100 transition"
        >
          Ver orden de origen ({incident.orderNumber || incident.orderId.substring(0, 8)}) →
        </Link>
      </div>

      {/* Main Header Banner */}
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
              Cliente: <span className="font-semibold text-slate-700">{incident.customerName || incident.customerId}</span>
              {incident.customerEmail && ` (${incident.customerEmail})`} • Registrada:{' '}
              {new Date(incident.createdAt).toLocaleString('es-GT', {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </p>
          </div>

          {incident.refundAmount !== undefined && incident.refundAmount > 0 && (
            <div className="text-left sm:text-right border-t sm:border-t-0 pt-3 sm:pt-0 border-slate-100">
              <span className="block text-xs uppercase tracking-wide text-slate-400 font-medium">
                Monto de Reembolso Calculado
              </span>
              <span className="font-mono font-extrabold text-2xl text-emerald-600">
                {incident.refundAmountFormatted || `GTQ ${(incident.refundAmount / 100).toFixed(2)}`}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Action Notification Banners */}
      {actionSuccess && (
        <div className="p-4 mb-6 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm flex items-center justify-between">
          <div className="flex items-center gap-2">
            <svg className="w-5 h-5 text-emerald-600 stroke-current fill-none stroke-2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
            <span>{actionSuccess}</span>
          </div>
          <button
            onClick={() => setActionSuccess(null)}
            className="text-xs font-semibold text-emerald-700 hover:text-emerald-900"
          >
            Cerrar
          </button>
        </div>
      )}

      {actionError && (
        <div className="p-4 mb-6 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-sm flex items-center justify-between">
          <div className="flex items-center gap-2">
            <svg className="w-5 h-5 text-rose-600 stroke-current fill-none stroke-2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
            <span>{actionError}</span>
          </div>
          <button
            onClick={() => setActionError(null)}
            className="text-xs font-semibold text-rose-700 hover:text-rose-900"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Action Controls Bar for Support Agents */}
      <div className="bg-slate-900 text-white rounded-xl p-5 mb-6 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-bold text-slate-100">
            Panel de Resolución de Incidencia
          </h3>
          <p className="text-xs text-slate-300 mt-0.5">
            {incident.status === 'REPORTED'
              ? 'La solicitud está pendiente de dictamen técnico. Puedes aprobarla o rechazarla.'
              : incident.status === 'APPROVED' || incident.status === 'COMPENSATING_PENDING'
              ? 'La solicitud está aprobada. Ejecuta la compensación (reembolso en PayKlik y reingreso de stock).'
              : incident.status === 'PROCESSED'
              ? 'Incidencia resuelta y compensada. Operación cerrada.'
              : 'Incidencia finalizada.'}
          </p>
        </div>

        <div className="flex items-center gap-3">
          {canApproveOrReject && (
            <>
              <button
                type="button"
                onClick={() => setShowRejectModal(true)}
                className="px-4 py-2 text-xs font-bold text-rose-300 bg-rose-950/80 hover:bg-rose-900 border border-rose-800 rounded-lg transition"
              >
                Rechazar Solicitud
              </button>
              <button
                type="button"
                onClick={() => setShowApproveModal(true)}
                className="px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-500 rounded-lg shadow-sm transition"
              >
                Aprobar Incidencia
              </button>
            </>
          )}

          {canProcess && (
            <button
              type="button"
              onClick={() => setShowProcessModal(true)}
              className="px-5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg shadow-sm transition flex items-center gap-2"
            >
              <svg className="w-4 h-4 stroke-current fill-none stroke-2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 10h18M7 15h1m4 0h1m-7 4h12a2 2 0 002-2V7a2 2 0 00-2-2H6a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
              <span>Procesar Reembolso y Stock</span>
            </button>
          )}

          {incident.status === 'PROCESSED' && (
            <span className="px-3 py-1.5 text-xs font-bold bg-emerald-950 text-emerald-400 border border-emerald-700 rounded-lg">
              Proceso Completado
            </span>
          )}

          {incident.status === 'REJECTED' && (
            <span className="px-3 py-1.5 text-xs font-bold bg-rose-950 text-rose-400 border border-rose-700 rounded-lg">
              Solicitud Rechazada
            </span>
          )}
        </div>
      </div>

      {/* Grid Layout with Details */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Columns */}
        <div className="lg:col-span-2 space-y-6">
          {/* Reason Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-slate-900">
              Descripción y Justificación del Cliente
            </h2>
            <div className="p-4 bg-slate-50 rounded-lg border border-slate-200 text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
              {incident.reason}
            </div>

            {incident.resolutionNotes && (
              <div>
                <span className="block text-xs font-semibold text-slate-500 uppercase mb-1">
                  Notas de resolución / Auditoría
                </span>
                <div className="p-3.5 bg-purple-50/50 rounded-lg border border-purple-200 text-sm text-purple-950 whitespace-pre-wrap">
                  {incident.resolutionNotes}
                </div>
              </div>
            )}

            {incident.evidenceUrl && (
              <div>
                <span className="block text-xs font-semibold text-slate-500 uppercase mb-1">
                  Evidencia fotográfica / enlace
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
                  <span>{incident.evidenceUrl}</span>
                  <span>↗</span>
                </a>
              </div>
            )}
          </div>

          {/* Items breakdown */}
          {incident.items && incident.items.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
              <h2 className="text-base font-bold text-slate-900 mb-3">
                Productos Afectados ({incident.items.length})
              </h2>
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left text-sm text-slate-600">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Producto</th>
                      <th className="px-4 py-3">SKU</th>
                      {incident.type === 'RETURN' && (
                        <th className="px-4 py-3">Movimiento de inventario</th>
                      )}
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
                        {incident.type === 'RETURN' && (
                          <td className="px-4 py-3.5 font-mono text-xs text-slate-500 break-all">
                            {item.inventoryMovementId ||
                              (incident.inventoryMovementId
                                ? 'Sin detalle por ítem'
                                : 'Pendiente')}
                          </td>
                        )}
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
                        <td colSpan={incident.type === 'RETURN' ? 5 : 4} className="px-4 py-3 font-semibold text-slate-900 text-right">
                          Total a Reembolsar:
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

        {/* Right Column: References & Integration Details */}
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm space-y-4 text-xs">
            <h3 className="font-bold text-slate-900 text-sm border-b border-slate-100 pb-2">
              Trazabilidad y Compensaciones
            </h3>

            <div>
              <span className="block text-slate-400 font-medium uppercase">
                ID de Orden Original
              </span>
              <span className="font-mono text-slate-800 font-semibold break-all">
                {incident.orderId}
              </span>
            </div>

            <div>
              <span className="block text-slate-400 font-medium uppercase">
                Reembolso PayKlik (PaymentPort)
              </span>
              <div className="mt-1 flex items-center gap-1.5">
                <span className={`w-2 h-2 rounded-full ${incident.refundPaymentId ? 'bg-emerald-500' : 'bg-amber-400'}`} />
                <span className="font-mono text-slate-800 font-bold break-all">
                  {incident.refundPaymentId || 'Sin reembolso emitido'}
                </span>
              </div>
            </div>

            <div>
              <span className="block text-slate-400 font-medium uppercase">
                Movimiento Inventario (InventoryPort)
              </span>
              <div className="mt-1 flex items-center gap-1.5">
                <span className={`w-2 h-2 rounded-full ${incident.inventoryMovementId ? 'bg-emerald-500' : 'bg-amber-400'}`} />
                <span className="font-mono text-slate-800 font-bold break-all">
                  {incident.inventoryMovementId || 'Sin reposición registrada'}
                </span>
              </div>
            </div>

            <div>
              <span className="block text-slate-400 font-medium uppercase">
                Agente Asignado
              </span>
              <span className="text-slate-800 font-semibold">
                {incident.assignedAgentId || user?.fullName || 'Sistema'}
              </span>
            </div>

            <div className="pt-2 border-t border-slate-100">
              <span className="block text-slate-400 font-medium uppercase">
                Fecha Creación
              </span>
              <span className="text-slate-700">
                {new Date(incident.createdAt).toLocaleString('es-GT', {
                  dateStyle: 'long',
                  timeStyle: 'medium',
                })}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Modal: Approve */}
      {showApproveModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <h3 className="text-lg font-bold text-slate-900">
              Aprobar Solicitud de Incidencia
            </h3>
            <p className="text-xs text-slate-600">
              Al aprobar la incidencia, el estado cambiará a <strong>APPROVED</strong> y quedará habilitada para procesar el reembolso y reposición de inventario.
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                Notas de aprobación (Opcional)
              </label>
              <textarea
                rows={3}
                value={approveNotes}
                onChange={(e) => setApproveNotes(e.target.value)}
                placeholder="Indica las razones o acuerdos con el cliente..."
                className="w-full p-2.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowApproveModal(false)}
                disabled={actionLoading}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleApprove}
                disabled={actionLoading}
                className="px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm"
              >
                {actionLoading ? 'Aprobando...' : 'Confirmar Aprobación'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Reject */}
      {showRejectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <h3 className="text-lg font-bold text-slate-900 text-rose-700">
              Rechazar Solicitud de Incidencia
            </h3>
            <p className="text-xs text-slate-600">
              Indica la razón por la cual se rechaza el reclamo o solicitud del cliente. Este motivo quedará registrado en el historial.
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                Motivo del rechazo <span className="text-rose-600">*</span>
              </label>
              <textarea
                rows={3}
                required
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Ej. Producto manipulado indebidamente, fuera de período de garantía..."
                className="w-full p-2.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowRejectModal(false)}
                disabled={actionLoading}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleReject}
                disabled={actionLoading}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg shadow-sm"
              >
                {actionLoading ? 'Rechazando...' : 'Confirmar Rechazo'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Process */}
      {showProcessModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <h3 className="text-lg font-bold text-slate-900 text-emerald-800">
              Procesar Compensación de Incidencia
            </h3>
            <p className="text-xs text-slate-600">
              Se ejecutará de forma atómica:
            </p>
            <ul className="text-xs text-slate-700 space-y-1 list-disc list-inside bg-slate-50 p-3 rounded-lg border border-slate-200">
              <li>Reembolso a través de PayKlik PaymentPort.</li>
              <li>Reingreso de unidades devueltas al inventario.</li>
              <li>Emisión de eventos idempotentes en Outbox.</li>
            </ul>
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">
                Notas de resolución (Opcional)
              </label>
              <textarea
                rows={2}
                value={processNotes}
                onChange={(e) => setProcessNotes(e.target.value)}
                placeholder="Notas de liquidación..."
                className="w-full p-2.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowProcessModal(false)}
                disabled={actionLoading}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleProcess}
                disabled={actionLoading}
                className="px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-sm flex items-center gap-1.5"
              >
                {actionLoading ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                    <span>Procesando...</span>
                  </>
                ) : (
                  <span>Ejecutar Compensación</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
