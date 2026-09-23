'use client';

import React, { useState } from 'react';
import type { LogiExpressWebhookRecord } from '../model/logiexpress-simulator.types';
import { useLogiExpressWebhooks } from '../hooks/use-logiexpress-webhooks';

const WEBHOOK_STATUS_BADGES: Record<string, { label: string; bg: string; text: string }> = {
  CREATED: { label: 'CREADA', bg: 'bg-blue-50 border-blue-200', text: 'text-blue-700' },
  IN_TRANSIT: { label: 'EN TRÁNSITO', bg: 'bg-amber-50 border-amber-200', text: 'text-amber-700' },
  OUT_FOR_DELIVERY: { label: 'EN REPARTO', bg: 'bg-purple-50 border-purple-200', text: 'text-purple-700' },
  DELIVERED: { label: 'ENTREGADA', bg: 'bg-emerald-50 border-emerald-200', text: 'text-emerald-700' },
  REJECTED: { label: 'RECHAZADA', bg: 'bg-rose-50 border-rose-200', text: 'text-rose-700' },
  FAILED: { label: 'FALLIDA', bg: 'bg-red-50 border-red-200', text: 'text-red-700' },
  INCIDENT: { label: 'INCIDENCIA', bg: 'bg-orange-50 border-orange-200', text: 'text-orange-700' },
};

export function LogiexpressWebhooksHistory() {
  const [page, setPage] = useState(1);
  const limit = 10;
  const { webhooks, total, totalPages, isLoading, refetchWebhooks } =
    useLogiExpressWebhooks(page, limit);

  const [expandedWebhook, setExpandedWebhook] =
    useState<LogiExpressWebhookRecord | null>(null);

  const sanitizeSignature = (sig: string) => {
    if (!sig || sig.length < 16) return sig || 'N/A';
    return `${sig.substring(0, 8)}...${sig.substring(sig.length - 8)}`;
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-rose-700">
            Auditoría Criptográfica
          </span>
          <h2 className="text-lg font-bold text-slate-900">
            Historial de Webhooks Emitidos ({total})
          </h2>
          <p className="text-xs text-slate-500">
            Registro de eventos HTTP disparados hacia el backend, con firma digital HMAC-SHA256 e indicación de flags especiales.
          </p>
        </div>

        <button
          type="button"
          onClick={() => refetchWebhooks()}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 self-start rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:border-slate-400 hover:bg-slate-50 disabled:opacity-50 sm:self-center"
        >
          <svg className="h-3.5 w-3.5 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
          </svg>
          Actualizar
        </button>
      </div>

      {isLoading && webhooks.length === 0 ? (
        <div className="mt-4 space-y-2">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-12 w-full animate-pulse rounded-xl bg-slate-100" />
          ))}
        </div>
      ) : webhooks.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-slate-200 py-10 text-center text-xs text-slate-500">
          No se han registrado webhooks aún. Puede disparar uno de demostración desde el detalle de cualquier envío.
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="py-3 px-3">Event ID</th>
                <th className="py-3 px-3">Guía / Tracking</th>
                <th className="py-3 px-3">Estado Notificado</th>
                <th className="py-3 px-3">Firma HMAC-SHA256</th>
                <th className="py-3 px-3">Flags Técnicos</th>
                <th className="py-3 px-3">Fecha Emisión</th>
                <th className="py-3 px-3 text-right">Ver</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {webhooks.map((record, index) => (
                <tr
                  key={`${record.eventId}-${index}`}
                  className="hover:bg-slate-50 transition"
                >
                  <td className="py-3 px-3 font-mono font-semibold text-slate-900 truncate max-w-[140px]">
                    {record.eventId}
                  </td>
                  <td className="py-3 px-3 font-mono font-bold text-rose-700">
                    {record.trackingId}
                  </td>
                  <td className="py-3 px-3">
                    {(() => {
                      const badge = WEBHOOK_STATUS_BADGES[record.status] || {
                        label: record.status,
                        bg: 'bg-slate-50 border-slate-200',
                        text: 'text-slate-700',
                      };
                      return (
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.bg} ${badge.text}`}
                        >
                          {badge.label}
                        </span>
                      );
                    })()}
                  </td>
                  <td className="py-3 px-3 font-mono text-[11px] text-slate-500">
                    {sanitizeSignature(record.signature)}
                  </td>
                  <td className="py-3 px-3">
                    <div className="flex flex-wrap gap-1">
                      {record.isDuplicate && (
                        <span className="rounded-full bg-purple-100 px-2 py-0.5 text-[10px] font-bold text-purple-800">
                          Duplicado
                        </span>
                      )}
                      {record.isOutOfOrder && (
                        <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-800">
                          Desordenado
                        </span>
                      )}
                      {record.signature.startsWith('corrupted_') && (
                        <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-800">
                          Firma Inválida
                        </span>
                      )}
                      {!record.isDuplicate &&
                        !record.isOutOfOrder &&
                        !record.signature.startsWith('corrupted_') && (
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                            Válido
                          </span>
                        )}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-[11px] text-slate-400">
                    {new Date(record.sentAt).toLocaleTimeString()}
                  </td>
                  <td className="py-3 px-3 text-right">
                    <button
                      type="button"
                      onClick={() => setExpandedWebhook(record)}
                      className="rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-white"
                    >
                      Payload
                    </button>
                  </td>
                </tr>
              ))}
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

      {/* Modal de Inspección del Payload JSON */}
      {expandedWebhook && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4">
          <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-rose-700">
                  Inspección de Webhook
                </span>
                <h3 className="text-base font-bold text-slate-900 font-mono">
                  {expandedWebhook.eventId}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setExpandedWebhook(null)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <span className="block text-[11px] font-bold uppercase text-slate-500">
                  Firma Completa (HMAC-SHA256 Header)
                </span>
                <p className="mt-1 break-all rounded-lg border border-slate-200 bg-slate-50 p-2 font-mono text-xs text-slate-700">
                  {expandedWebhook.signature}
                </p>
              </div>

              <div>
                <span className="block text-[11px] font-bold uppercase text-slate-500">
                  Cuerpo JSON Transmitido
                </span>
                <pre className="mt-1 max-h-60 overflow-y-auto rounded-xl border border-slate-200 bg-slate-900 p-3 font-mono text-xs text-emerald-400">
                  {JSON.stringify(
                    {
                      eventId: expandedWebhook.eventId,
                      eventType: expandedWebhook.eventType,
                      shipmentId: expandedWebhook.shipmentId,
                      trackingId: expandedWebhook.trackingId,
                      orderId: expandedWebhook.orderId,
                      status: expandedWebhook.status,
                      timestamp: expandedWebhook.timestamp,
                      reason: expandedWebhook.reason,
                    },
                    null,
                    2,
                  )}
                </pre>
              </div>
            </div>

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setExpandedWebhook(null)}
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
