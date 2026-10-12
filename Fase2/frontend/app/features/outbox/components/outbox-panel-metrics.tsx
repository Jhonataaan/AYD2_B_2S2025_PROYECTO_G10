import type { OutboxPanelMetrics as OutboxPanelMetricsData } from '../model/outbox.types';
import { formatOutboxAge, formatOutboxDate } from './outbox-date';

export function OutboxPanelMetrics({
  metrics,
  isLoading,
  error,
}: {
  metrics: OutboxPanelMetricsData | undefined;
  isLoading: boolean;
  error: unknown;
}) {
  if (isLoading && !metrics) {
    return (
      <div
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5"
        role="status"
        aria-busy="true"
      >
        <span className="sr-only">Cargando métricas de Outbox</span>
        {Array.from({ length: 5 }, (_, index) => (
          <div
            key={index}
            className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white"
          />
        ))}
      </div>
    );
  }

  const values = [
    {
      key: 'pending',
      label: 'Pendientes',
      status: 'PENDING',
      value: metrics ? String(metrics.pendingCount) : '—',
      color: 'text-slate-800',
    },
    {
      key: 'retry-scheduled',
      label: 'En espera de reintento',
      status: 'RETRY_SCHEDULED',
      value: metrics ? String(metrics.retryScheduledCount) : '—',
      color: 'text-amber-800',
    },
    {
      key: 'retry-attempts',
      label: 'Reprogramaciones acumuladas',
      status: 'RETRY_SCHEDULED',
      value: metrics ? String(metrics.retryAttemptCount) : '—',
      color: 'text-orange-800',
    },
    {
      key: 'dead-letter',
      label: 'Dead letter',
      status: 'DEAD_LETTER',
      value: metrics ? String(metrics.deadLetterCount) : '—',
      color: 'text-rose-700',
    },
  ];

  return (
    <section aria-label="Métricas de Outbox" className="space-y-2">
      {error != null && (
        <p role="alert" className="text-xs font-semibold text-rose-700">
          No se pudieron actualizar los contadores del panel.
        </p>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {values.map((item) => (
          <article
            key={item.key}
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              {item.label}
            </p>
            <p className={`mt-1 text-2xl font-black ${item.color}`}>
              {item.value}
            </p>
          </article>
        ))}
        <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Trabajo activo más antiguo
          </p>
          <p className="mt-1 text-lg font-black text-cyan-800">
            {metrics
              ? formatOutboxAge(metrics.oldestActiveJobCreatedAt, metrics.asOf)
              : '—'}
          </p>
          {metrics?.oldestActiveJobCreatedAt && (
            <p className="mt-1 text-[10px] text-slate-500">
              Creado {formatOutboxDate(metrics.oldestActiveJobCreatedAt)}
            </p>
          )}
        </article>
      </div>
      {metrics && (
        <p className="text-right text-[10px] text-slate-400">
          Corte de métricas: {formatOutboxDate(metrics.asOf)}
        </p>
      )}
    </section>
  );
}
