import type { ReconciliationSummary } from '../model/payment-reconciliation.types';
import { formatReconciliationAge } from '../lib/reconciliation-view';

export function ReconciliationSummaryCards({
  summary,
  isLoading,
}: {
  summary: ReconciliationSummary | undefined;
  isLoading: boolean;
}) {
  if (isLoading && !summary) {
    return (
      <div
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5"
        role="status"
        aria-busy="true"
      >
        <span className="sr-only">Cargando resumen de conciliación</span>
        {Array.from({ length: 5 }, (_, index) => (
          <div
            key={index}
            className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white"
          />
        ))}
      </div>
    );
  }

  const cards = [
    {
      label: 'En verificación',
      hint: 'Cobros sin resultado de la pasarela',
      value: summary ? String(summary.unknown) : '—',
      color: 'text-orange-700',
    },
    {
      label: 'Huérfanos',
      hint: 'Pendientes sin respuesta hace tiempo',
      value: summary ? String(summary.pendingStale) : '—',
      color: 'text-amber-800',
    },
    {
      label: 'Requieren atención',
      hint: 'Agotaron los reintentos automáticos',
      value: summary ? String(summary.needsAttention) : '—',
      color: 'text-rose-700',
    },
    {
      label: 'Resueltos en 24 h',
      hint: 'Aprobados o rechazados al conciliar',
      value: summary ? String(summary.resolvedLast24h) : '—',
      color: 'text-emerald-700',
    },
    {
      label: 'Más antiguo sin resolver',
      hint: 'Tiempo sin resultado definitivo',
      value: summary
        ? formatReconciliationAge(summary.oldestUnresolvedSeconds)
        : '—',
      color: 'text-slate-800',
    },
  ];

  return (
    <section
      aria-label="Resumen de conciliación"
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5"
    >
      {cards.map((card) => (
        <article
          key={card.label}
          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
        >
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
            {card.label}
          </p>
          <p className={`mt-1 text-2xl font-black ${card.color}`}>
            {card.value}
          </p>
          <p className="mt-1 text-[10px] text-slate-500">{card.hint}</p>
        </article>
      ))}
    </section>
  );
}
