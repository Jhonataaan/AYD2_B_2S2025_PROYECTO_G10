'use client';

import Link from 'next/link';
import { useState } from 'react';
import { getApiErrorMessage } from '../../../shared/http/api-error';
import { useNotificationHistory } from '../hooks/use-notification-history';
import type {
  NotificationChannel,
  NotificationDeliveryStatus,
  NotificationHistoryFilters,
  NotificationHistoryItem,
} from '../model/notifications.types';

const CHANNEL_LABELS: Record<NotificationChannel, string> = {
  EMAIL: 'Correo',
  SMS: 'SMS',
  PUSH: 'Push',
};

const STATUS_PRESENTATION: Record<
  NotificationDeliveryStatus,
  { label: string; className: string }
> = {
  PENDING: {
    label: 'Pendiente',
    className: 'bg-amber-50 text-amber-800 ring-amber-200',
  },
  SENT: {
    label: 'Aceptada por el proveedor',
    className: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  },
  FAILED: {
    label: 'Fallida',
    className: 'bg-rose-50 text-rose-800 ring-rose-200',
  },
};

interface NotificationHistoryCardProps {
  orderId?: string;
}

export function NotificationHistoryCard({
  orderId,
}: NotificationHistoryCardProps = {}) {
  const [page, setPage] = useState(1);
  const [channelFilter, setChannelFilter] = useState<
    NotificationChannel | 'ALL'
  >('ALL');
  const [statusFilter, setStatusFilter] = useState<
    NotificationDeliveryStatus | 'ALL'
  >('ALL');
  const isOrderHistory = Boolean(orderId);
  const filters: NotificationHistoryFilters = {
    ...(orderId ? { orderId } : {}),
    ...(channelFilter !== 'ALL' ? { channel: channelFilter } : {}),
    ...(statusFilter !== 'ALL' ? { status: statusFilter } : {}),
  };
  const { history, isLoading, isFetching, error, refetch } =
    useNotificationHistory(page, filters);
  const hasActiveFilters = channelFilter !== 'ALL' || statusFilter !== 'ALL';

  function clearFilters() {
    setChannelFilter('ALL');
    setStatusFilter('ALL');
    setPage(1);
  }

  function changePage(nextPage: number) {
    setPage(Math.max(1, Math.min(nextPage, history?.totalPages ?? 1)));
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">
            {isOrderHistory
              ? 'Notificaciones de esta orden'
              : 'Historial de notificaciones'}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {isOrderHistory
              ? 'Consulta el estado y los metadatos de los avisos asociados a esta orden.'
              : 'Consulta el estado y los metadatos del envío. El contenido del mensaje no se muestra aquí.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refetch()}
          disabled={isFetching}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60"
        >
          {isFetching ? 'Actualizando…' : 'Actualizar'}
        </button>
      </div>

      {!isOrderHistory && (
        <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
          <label className="text-xs font-semibold text-slate-600">
            Canal
            <select
              value={channelFilter}
              onChange={(event) => {
                setChannelFilter(event.target.value as NotificationChannel | 'ALL');
                setPage(1);
              }}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
            >
              <option value="ALL">Todos los canales</option>
              {Object.entries(CHANNEL_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-600">
            Estado
            <select
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(
                  event.target.value as NotificationDeliveryStatus | 'ALL',
                );
                setPage(1);
              }}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
            >
              <option value="ALL">Todos los estados</option>
              {Object.entries(STATUS_PRESENTATION).map(([value, presentation]) => (
                <option key={value} value={value}>
                  {presentation.label}
                </option>
              ))}
            </select>
          </label>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
            >
              Limpiar filtros
            </button>
          )}
        </div>
      )}

      {isLoading ? (
        <div
          className="animate-pulse space-y-3"
          aria-label="Cargando historial"
        >
          {[1, 2, 3].map((item) => (
            <div
              key={item}
              className="h-20 rounded-lg border border-slate-100 bg-slate-100"
            />
          ))}
        </div>
      ) : error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
        >
          <span>
            {getApiErrorMessage(error, 'No fue posible cargar tu historial.')}
          </span>
          <button
            type="button"
            onClick={() => void refetch()}
            className="font-semibold underline underline-offset-2"
          >
            Reintentar
          </button>
        </div>
      ) : history && history.items.length > 0 ? (
        <>
          <ul className="divide-y divide-slate-100">
            {history.items.map((item) => (
              <NotificationHistoryRow
                key={item.id}
                item={item}
                showOrderLink={!isOrderHistory}
              />
            ))}
          </ul>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <p className="text-xs text-slate-500">
              {history.total} {history.total === 1 ? 'registro' : 'registros'}
              {' · '}Página {history.page} de {history.totalPages}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => changePage(page - 1)}
                disabled={page <= 1 || isFetching}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Anterior
              </button>
              <button
                type="button"
                onClick={() => changePage(page + 1)}
                disabled={page >= history.totalPages || isFetching}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Siguiente
              </button>
            </div>
          </div>
        </>
      ) : hasActiveFilters ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-5 py-10 text-center">
          <p className="text-sm font-semibold text-slate-800">
            No hay notificaciones con esos filtros
          </p>
          <button
            type="button"
            onClick={clearFilters}
            className="mt-2 text-xs font-semibold text-blue-700 underline underline-offset-2"
          >
            Limpiar filtros
          </button>
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-5 py-10 text-center">
          <p className="text-sm font-semibold text-slate-800">
            {isOrderHistory
              ? 'Aún no hay notificaciones para esta orden'
              : 'Aún no tienes notificaciones'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {isOrderHistory
              ? 'Los resultados del procesamiento de sus avisos aparecerán aquí.'
              : 'Cuando ocurra un cambio de estado en una orden o un pago, aparecerá aquí el resultado del procesamiento.'}
          </p>
        </div>
      )}
    </section>
  );
}

function NotificationHistoryRow({
  item,
  showOrderLink,
}: {
  item: NotificationHistoryItem;
  showOrderLink: boolean;
}) {
  const status = STATUS_PRESENTATION[item.status];

  return (
    <li className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-slate-900">
            {getEventLabel(item.eventType)}
          </span>
          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
            {CHANNEL_LABELS[item.channel]}
          </span>
          <span
            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${status.className}`}
          >
            {status.label}
          </span>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          {item.sentAt
            ? `Aceptada ${formatDate(item.sentAt)}`
            : `Actualizada ${formatDate(item.updatedAt)}`}{' '}
          · versión {item.payloadVersion} ·{' '}
          {item.attemptCount}{' '}
          {item.attemptCount === 1 ? 'intento' : 'intentos'}
        </p>
        {item.status === 'FAILED' && item.sanitizedErrorCode && (
          <p className="mt-1 font-mono text-[11px] text-rose-700">
            Código: {item.sanitizedErrorCode}
          </p>
        )}
      </div>
      {showOrderLink && item.orderId && (
        <Link
          href={`/orders/${encodeURIComponent(item.orderId)}`}
          className="shrink-0 text-xs font-semibold text-blue-700 underline-offset-2 hover:underline"
        >
          Ver orden
        </Link>
      )}
    </li>
  );
}

const INCIDENT_EVENT_LABELS: Record<string, string> = {
  INCIDENT_REPORTED: 'Incidencia recibida',
  INCIDENT_APPROVED: 'Incidencia aprobada',
  INCIDENT_REJECTED: 'Incidencia rechazada',
  INCIDENT_PROCESSED: 'Incidencia resuelta',
  INCIDENT_COMPENSATING_PENDING: 'Resolución de incidencia en proceso',
  INCIDENT_CANCELLED: 'Incidencia cancelada',
};

function getEventLabel(eventType: string): string {
  if (eventType === 'CREDIT_APPROVED') return 'Crédito aprobado';
  if (eventType === 'CREDIT_REJECTED') return 'Crédito rechazado';
  if (eventType === 'ORDER_STATUS_CHANGED') return 'Cambio de estado de orden';
  if (eventType === 'PAYMENT_STATUS_UNKNOWN') return 'Pago en verificación';
  if (eventType === 'PAYMENT_REJECTED') return 'Pago rechazado';
  if (eventType === 'PAYMENT_STATUS_CHANGED') return 'Cambio de estado de pago';
  if (eventType === 'SHIPMENT_INCIDENT_REPORTED') return 'Incidencia de envío';
  if (INCIDENT_EVENT_LABELS[eventType]) return INCIDENT_EVENT_LABELS[eventType];
  return eventType;
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('es-GT', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}
