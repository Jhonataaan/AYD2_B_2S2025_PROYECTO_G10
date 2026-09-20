'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import {
  OUTBOX_JOB_STATUSES,
  type OutboxJobStatus,
  type OutboxJobsFilters,
} from '../model/outbox.types';
import { useOutboxJobs } from '../hooks/use-outbox-jobs';
import { useOutboxPanelMetrics } from '../hooks/use-outbox-panel-metrics';
import { getOutboxStatusLabel } from './outbox-status-badge';
import { toOutboxCreatedAtRange } from './outbox-date';
import { OutboxJobsTable } from './outbox-jobs-table';
import { OutboxPanelMetrics } from './outbox-panel-metrics';

const PAGE_SIZE = 20;

export function OutboxPanel() {
  const [filters, setFilters] = useState<OutboxJobsFilters>({
    page: 1,
    pageSize: PAGE_SIZE,
  });
  const [statusInput, setStatusInput] = useState<OutboxJobStatus | ''>('');
  const [jobTypeInput, setJobTypeInput] = useState('');
  const [aggregateIdInput, setAggregateIdInput] = useState('');
  const [createdFromInput, setCreatedFromInput] = useState('');
  const [createdThroughInput, setCreatedThroughInput] = useState('');
  const { jobs, meta, isLoading, isFetching, error, refetch } =
    useOutboxJobs(filters);
  const panelMetrics = useOutboxPanelMetrics();
  const isRefreshing = isFetching || panelMetrics.isFetching;

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const jobType = jobTypeInput.trim();
    const aggregateId = aggregateIdInput.trim();
    const createdAtRange = toOutboxCreatedAtRange(
      createdFromInput,
      createdThroughInput,
    );

    setFilters({
      page: 1,
      pageSize: PAGE_SIZE,
      ...(statusInput ? { status: statusInput } : {}),
      ...(jobType ? { jobType } : {}),
      ...(aggregateId ? { aggregateId } : {}),
      ...createdAtRange,
    });
  }

  function clearFilters() {
    setStatusInput('');
    setJobTypeInput('');
    setAggregateIdInput('');
    setCreatedFromInput('');
    setCreatedThroughInput('');
    setFilters({ page: 1, pageSize: PAGE_SIZE });
  }

  function changePage(page: number) {
    setFilters((current) => ({ ...current, page }));
  }

  function refreshPanel() {
    void Promise.all([refetch(), panelMetrics.refetch()]);
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-rose-200 bg-rose-50/50 p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-rose-700">
              Administración Técnica &amp; QA
            </span>
            <h1 className="mt-1 text-2xl font-black text-slate-900">
              Outbox transaccional
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-slate-600">
              Supervisa trabajos persistidos, intentos, reprogramaciones y
              errores técnicos sanitizados. Esta vista es de solo lectura y no
              expone el payload del trabajo.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/system/health"
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Diagnóstico del sistema
            </Link>
            <Link
              href="/admin/simulators"
              className="rounded-xl border border-rose-200 bg-white px-4 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-50"
            >
              ← Volver a Administración
            </Link>
          </div>
        </div>
      </section>

      <OutboxPanelMetrics
        metrics={panelMetrics.metrics}
        isLoading={panelMetrics.isLoading}
        error={panelMetrics.error}
      />

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <form
          onSubmit={handleSearch}
          className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-[1fr_1.5fr_1.5fr_1fr_1fr_auto_auto]"
        >
          <label className="text-xs font-semibold text-slate-600">
            Estado
            <select
              value={statusInput}
              onChange={(event) =>
                setStatusInput(event.target.value as OutboxJobStatus | '')
              }
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-rose-300 focus:outline-none focus:ring-2 focus:ring-rose-100"
            >
              <option value="">Todos</option>
              {OUTBOX_JOB_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {getOutboxStatusLabel(status)}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-600">
            Tipo de trabajo (exacto)
            <input
              type="text"
              maxLength={160}
              value={jobTypeInput}
              onChange={(event) => setJobTypeInput(event.target.value)}
              placeholder="Ej. PAYMENT_CAPTURE_REQUESTED"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-rose-300 focus:outline-none focus:ring-2 focus:ring-rose-100"
            />
          </label>
          <label className="text-xs font-semibold text-slate-600">
            Agregado
            <input
              type="text"
              maxLength={128}
              value={aggregateIdInput}
              onChange={(event) => setAggregateIdInput(event.target.value)}
              placeholder="ID del agregado"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-rose-300 focus:outline-none focus:ring-2 focus:ring-rose-100"
            />
          </label>
          <label className="text-xs font-semibold text-slate-600">
            Creado desde (hora local)
            <input
              type="date"
              max={createdThroughInput || undefined}
              value={createdFromInput}
              onChange={(event) => setCreatedFromInput(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-rose-300 focus:outline-none focus:ring-2 focus:ring-rose-100"
            />
          </label>
          <label className="text-xs font-semibold text-slate-600">
            Creado hasta (incl., hora local)
            <input
              type="date"
              min={createdFromInput || undefined}
              value={createdThroughInput}
              onChange={(event) => setCreatedThroughInput(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-rose-300 focus:outline-none focus:ring-2 focus:ring-rose-100"
            />
          </label>
          <button
            type="submit"
            className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-white transition hover:bg-slate-800"
          >
            Filtrar
          </button>
          <button
            type="button"
            onClick={clearFilters}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-slate-600 transition hover:bg-slate-50"
          >
            Limpiar
          </button>
        </form>
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Trabajos registrados
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {meta.totalItems} resultado{meta.totalItems === 1 ? '' : 's'}
            </p>
          </div>
          <div className="flex items-center gap-3">
            {isRefreshing && (
              <span className="text-xs text-slate-400">Actualizando…</span>
            )}
            <button
              type="button"
              onClick={refreshPanel}
              disabled={isRefreshing}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              Actualizar
            </button>
          </div>
        </div>

        {error && jobs.length > 0 && (
          <p
            role="alert"
            className="px-5 py-3 text-xs font-semibold text-rose-700"
          >
            No se pudo actualizar. Se muestran los últimos datos disponibles.
          </p>
        )}

        {meta.pageLimitReached && (
          <p className="border-b border-amber-200 bg-amber-50 px-5 py-3 text-xs text-amber-800">
            El desplazamiento está limitado a 100,000 filas por eficiencia. Usa
            los filtros para acotar los resultados.
          </p>
        )}

        {isLoading ? (
          <div className="space-y-3 p-5" aria-label="Cargando trabajos">
            <div className="h-8 animate-pulse rounded-lg bg-slate-100" />
            <div className="h-12 animate-pulse rounded-lg bg-slate-100" />
            <div className="h-12 animate-pulse rounded-lg bg-slate-100" />
            <div className="h-12 animate-pulse rounded-lg bg-slate-100" />
          </div>
        ) : error && jobs.length === 0 ? (
          <p
            role="alert"
            className="px-5 py-12 text-center text-sm font-semibold text-rose-700"
          >
            No se pudo cargar la Outbox. Verifica tu sesión o intenta de nuevo.
          </p>
        ) : jobs.length === 0 ? (
          <p className="px-5 py-12 text-center text-sm text-slate-400">
            No hay trabajos Outbox que coincidan con los filtros.
          </p>
        ) : (
          <OutboxJobsTable jobs={jobs} />
        )}

        <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3">
          <span className="text-xs text-slate-500">
            Página {meta.page} de {meta.totalPages}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => changePage(meta.page - 1)}
              disabled={meta.page <= 1 || isFetching}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-40"
            >
              Anterior
            </button>
            <button
              type="button"
              onClick={() => changePage(meta.page + 1)}
              disabled={meta.page >= meta.totalPages || isFetching}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-40"
            >
              Siguiente
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
