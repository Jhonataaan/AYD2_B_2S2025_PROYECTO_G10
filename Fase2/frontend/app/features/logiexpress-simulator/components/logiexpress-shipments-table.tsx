'use client';

import React, { useState } from 'react';
import type {
  LogiExpressShipmentRecord,
  LogiExpressShipmentStatus,
} from '../model/logiexpress-simulator.types';
import { useLogiExpressShipments } from '../hooks/use-logiexpress-shipments';
import { useLogiExpressWebhooks } from '../hooks/use-logiexpress-webhooks';

const STATUS_BADGES: Record<
  LogiExpressShipmentStatus,
  { label: string; bg: string; text: string }
> = {
  CREATED: { label: 'CREADA', bg: 'bg-blue-50 border-blue-200', text: 'text-blue-700' },
  IN_TRANSIT: { label: 'EN TRÁNSITO', bg: 'bg-amber-50 border-amber-200', text: 'text-amber-700' },
  OUT_FOR_DELIVERY: { label: 'EN REPARTO', bg: 'bg-purple-50 border-purple-200', text: 'text-purple-700' },
  DELIVERED: { label: 'ENTREGADA', bg: 'bg-emerald-50 border-emerald-200', text: 'text-emerald-700' },
  REJECTED: { label: 'RECHAZADA', bg: 'bg-rose-50 border-rose-200', text: 'text-rose-700' },
  FAILED: { label: 'FALLIDA', bg: 'bg-red-50 border-red-200', text: 'text-red-700' },
};

export function LogiexpressShipmentsTable() {
  const [page, setPage] = useState(1);
  const limit = 10;
  const { shipments, total, totalPages, isLoading, refetchShipments } =
    useLogiExpressShipments(page, limit);

  const { emitWebhook, isEmitting } = useLogiExpressWebhooks();

  const [selectedShipment, setSelectedShipment] =
    useState<LogiExpressShipmentRecord | null>(null);
  const [targetStatus, setTargetStatus] =
    useState<LogiExpressShipmentStatus>('IN_TRANSIT');
  const [statusReason, setStatusReason] = useState<string>('');
  const [webhookFeedback, setWebhookFeedback] = useState<string | null>(null);

  const handleTriggerWebhook = async () => {
    if (!selectedShipment) return;
    setWebhookFeedback(null);
    try {
      await emitWebhook({
        trackingId: selectedShipment.trackingId,
        shipmentId: selectedShipment.id,
        status: targetStatus,
        reason: statusReason.trim() || undefined,
      });
      setWebhookFeedback(`Webhook emitido exitosamente como ${targetStatus}.`);
      setSelectedShipment((prev) =>
        prev ? { ...prev, status: targetStatus } : null,
      );
      refetchShipments();
      setTimeout(() => setWebhookFeedback(null), 4000);
    } catch {
      // Handled in emitError
    }
  };

  const [isCreatingDemo, setIsCreatingDemo] = useState(false);
  const [demoFeedback, setDemoFeedback] = useState<{ msg: string; isError?: boolean } | null>(null);

  const handleCreateDemoShipment = async () => {
    setIsCreatingDemo(true);
    setDemoFeedback(null);
    try {
      const created = await (await import('../api/logiexpress-simulator.api')).createLogiExpressDemoShipment();
      setDemoFeedback({
        msg: `Guía generada exitosamente: ${created.trackingId} (Orden: ${created.orderId})`,
      });
      refetchShipments();
      setTimeout(() => setDemoFeedback(null), 5000);
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        'Error al generar guía con el simulador.';
      setDemoFeedback({ msg: `Simulador rechazó/falló la solicitud: ${msg}`, isError: true });
      setTimeout(() => setDemoFeedback(null), 6000);
    } finally {
      setIsCreatingDemo(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-rose-700">
            Registro Operativo
          </span>
          <h2 className="text-lg font-bold text-slate-900">
            Guías y Envíos Emitidos ({total})
          </h2>
          <p className="text-xs text-slate-500">
            Haga clic en una fila para inspeccionar los detalles del paquete o disparar un webhook demo de actualización.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-center">
          <button
            type="button"
            onClick={handleCreateDemoShipment}
            disabled={isCreatingDemo || isLoading}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-50"
          >
            <svg className="h-3.5 w-3.5 text-slate-300" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            {isCreatingDemo ? 'Generando...' : 'Generar Guía Demo'}
          </button>

          <button
            type="button"
            onClick={() => refetchShipments()}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-slate-400 hover:bg-slate-50 disabled:opacity-50"
          >
            <svg className="h-3.5 w-3.5 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            Actualizar
          </button>
        </div>
      </div>

      {demoFeedback && (
        <div
          className={`mt-3 rounded-xl p-3 text-xs font-semibold ${
            demoFeedback.isError
              ? 'border border-rose-200 bg-rose-50 text-rose-800'
              : 'border border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          {demoFeedback.msg}
        </div>
      )}

      {isLoading && shipments.length === 0 ? (
        <div className="mt-4 space-y-2">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-12 w-full animate-pulse rounded-xl bg-slate-100" />
          ))}
        </div>
      ) : shipments.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-slate-200 py-10 text-center text-xs text-slate-500">
          No hay envíos registrados aún. Al confirmar despachos a domicilio en SGO-Logic aparecerán aquí automáticamente.
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="py-3 px-3">Tracking / Guía</th>
                <th className="py-3 px-3">ID Orden</th>
                <th className="py-3 px-3">Destinatario</th>
                <th className="py-3 px-3">Estado</th>
                <th className="py-3 px-3">Fecha</th>
                <th className="py-3 px-3 text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {shipments.map((shipment) => {
                const badge = STATUS_BADGES[shipment.status] || STATUS_BADGES.CREATED;
                const isSelected = selectedShipment?.id === shipment.id;

                return (
                  <tr
                    key={shipment.id}
                    onClick={() => setSelectedShipment(shipment)}
                    className={`cursor-pointer transition hover:bg-slate-50 ${
                      isSelected ? 'bg-rose-50/60' : ''
                    }`}
                  >
                    <td className="py-3 px-3 font-mono font-bold text-slate-900">
                      {shipment.trackingId}
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-600">
                      {shipment.orderId}
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-semibold text-slate-800">
                        {shipment.recipientName}
                      </div>
                      <div className="text-[10px] text-slate-400 truncate max-w-xs">
                        {shipment.address}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <span
                        className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.bg} ${badge.text}`}
                      >
                        {badge.label}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-[11px] text-slate-400">
                      {new Date(shipment.createdAt).toLocaleTimeString()} {new Date(shipment.createdAt).toLocaleDateString()}
                    </td>
                    <td className="py-3 px-3 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedShipment(shipment);
                        }}
                        className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-white"
                      >
                        Detalle
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {/* Paginación */}
          {totalPages > 1 && (
            <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
              <span>
                Página {page} de {totalPages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold disabled:opacity-40"
                >
                  Anterior
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold disabled:opacity-40"
                >
                  Siguiente
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal / Drawer de Detalle del Envío */}
      {selectedShipment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4">
          <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-rose-700">
                  Detalle del Envío
                </span>
                <h3 className="text-xl font-black text-slate-900 font-mono">
                  {selectedShipment.trackingId}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedShipment(null)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <span className="text-[10px] font-bold uppercase text-slate-400">
                  Identificador de Orden
                </span>
                <p className="mt-1 font-mono font-semibold text-slate-800">
                  {selectedShipment.orderId}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <span className="text-[10px] font-bold uppercase text-slate-400">
                  Estado Actual
                </span>
                <div className="mt-1">
                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                      (STATUS_BADGES[selectedShipment.status] || STATUS_BADGES.CREATED).bg
                    } ${
                      (STATUS_BADGES[selectedShipment.status] || STATUS_BADGES.CREATED).text
                    }`}
                  >
                    {(STATUS_BADGES[selectedShipment.status] || STATUS_BADGES.CREATED).label}
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <span className="text-[10px] font-bold uppercase text-slate-400">
                  Destinatario y Contacto
                </span>
                <p className="mt-1 font-semibold text-slate-800">
                  {selectedShipment.recipientName}
                </p>
                <p className="text-slate-500">{selectedShipment.phone}</p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <span className="text-[10px] font-bold uppercase text-slate-400">
                  Dirección de Entrega
                </span>
                <p className="mt-1 font-semibold text-slate-800">
                  {selectedShipment.address}
                </p>
                <p className="text-slate-500">
                  {selectedShipment.city}, {selectedShipment.department}
                </p>
              </div>
            </div>

            {/* Artículos del paquete */}
            <div className="mt-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Artículos en la Guía ({selectedShipment.items?.length || 0})
              </h4>
              {selectedShipment.items && selectedShipment.items.length > 0 ? (
                <div className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
                  {selectedShipment.items.map((it, idx) => (
                    <div key={idx} className="flex justify-between p-2.5 text-xs">
                      <div>
                        <span className="font-semibold text-slate-800">
                          {it.description || 'Artículo general'}
                        </span>
                        <span className="ml-2 font-mono text-[11px] text-slate-400">
                          SKU: {it.sku || 'N/A'}
                        </span>
                      </div>
                      <span className="font-bold text-slate-700">
                        x{it.quantity || 1}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-1 text-xs text-slate-400">
                  (Sin desglose detallado de ítems en la guía simplificada)
                </p>
              )}
            </div>

            {/* Disparar Webhook Demo */}
            <div className="mt-6 rounded-2xl border border-rose-200 bg-rose-50/40 p-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-rose-800">
                Simular Evento Webhook hacia SGO-Logic
              </h4>
              <p className="mt-1 text-[11px] text-slate-600">
                Dispara una actualización de estado firmada con HMAC-SHA256 como si el repartidor de LogiExpress hubiera escaneado el paquete en ruta.
              </p>

              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="target-status-select" className="block text-[11px] font-semibold text-slate-700">
                    Nuevo Estado a Notificar
                  </label>
                  <select
                    id="target-status-select"
                    value={targetStatus}
                    onChange={(e) =>
                      setTargetStatus(e.target.value as LogiExpressShipmentStatus)
                    }
                    className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-rose-500 focus:outline-none"
                  >
                    <option value="IN_TRANSIT">En Tránsito (IN_TRANSIT)</option>
                    <option value="OUT_FOR_DELIVERY">En Reparto (OUT_FOR_DELIVERY)</option>
                    <option value="DELIVERED">Entregada con Éxito (DELIVERED)</option>
                    <option value="REJECTED">Rechazada por Cliente (REJECTED)</option>
                    <option value="FAILED">Intento Fallido (FAILED)</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="target-reason-input" className="block text-[11px] font-semibold text-slate-700">
                    Motivo u Observación (Opcional)
                  </label>
                  <input
                    id="target-reason-input"
                    type="text"
                    value={statusReason}
                    onChange={(e) => setStatusReason(e.target.value)}
                    placeholder="Ej. Recibido en garita principal"
                    className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-rose-500 focus:outline-none"
                  />
                </div>
              </div>

              {webhookFeedback && (
                <div className="mt-2 rounded-xl bg-emerald-100 p-2 text-xs font-semibold text-emerald-800">
                  {webhookFeedback}
                </div>
              )}

              <div className="mt-3 flex justify-end">
                <button
                  type="button"
                  onClick={handleTriggerWebhook}
                  disabled={isEmitting}
                  className="rounded-xl bg-rose-700 px-4 py-2 text-xs font-bold uppercase tracking-wider text-white transition hover:bg-rose-800 disabled:opacity-50"
                >
                  {isEmitting ? 'Transmitiendo Webhook...' : 'Emitir Webhook Firmado'}
                </button>
              </div>
            </div>

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedShipment(null)}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
