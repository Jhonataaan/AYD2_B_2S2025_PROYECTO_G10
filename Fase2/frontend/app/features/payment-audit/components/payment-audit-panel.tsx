'use client';

import { useState, type FormEvent } from 'react';
import { toOutboxCreatedAtRange } from '../../outbox/components/outbox-date';
import { usePaymentAuditLog } from '../hooks/use-payment-audit-log';
import {
  AUDIT_CHANNEL_LABELS,
  AUDIT_CHANNELS,
  AUDIT_KIND_LABELS,
  AUDIT_KINDS,
  AUDIT_RESULT_LABELS,
  AUDIT_RESULTS,
} from '../lib/payment-audit-view';
import type {
  PaymentAuditChannel,
  PaymentAuditFilters,
  PaymentAuditKind,
  PaymentAuditResult,
} from '../model/payment-audit.types';
import { PaymentAuditTable } from './payment-audit-table';

const PAGE_SIZE = 20;
const BASE_FILTERS: PaymentAuditFilters = { page: 1, pageSize: PAGE_SIZE };

export function PaymentAuditPanel() {
  const [filters, setFilters] = useState<PaymentAuditFilters>(BASE_FILTERS);
  const [channelInput, setChannelInput] = useState<PaymentAuditChannel | ''>('');
  const [kindInput, setKindInput] = useState<PaymentAuditKind | ''>('');
  const [resultInput, setResultInput] = useState<PaymentAuditResult | ''>('');
  const [orderNumberInput, setOrderNumberInput] = useState('');
  const [createdFromInput, setCreatedFromInput] = useState('');
  const [createdThroughInput, setCreatedThroughInput] = useState('');
  const { entries, meta, isLoading, isFetching, error, refetch } =
    usePaymentAuditLog(filters);

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const orderNumber = orderNumberInput.trim();
    const createdAtRange = toOutboxCreatedAtRange(
      createdFromInput,
      createdThroughInput,
    );

    setFilters({
      page: 1,
      pageSize: PAGE_SIZE,
      ...(channelInput ? { channel: channelInput } : {}),
      ...(kindInput ? { kind: kindInput } : {}),
      ...(resultInput ? { result: resultInput } : {}),
      ...(orderNumber ? { orderNumber } : {}),
      ...createdAtRange,
    });
  }

  function clearFilters() {
    setChannelInput('');
    setKindInput('');
    setResultInput('');
    setOrderNumberInput('');
    setCreatedFromInput('');
    setCreatedThroughInput('');
    setFilters(BASE_FILTERS);
  }

  function changePage(page: number) {
    setFilters((current) => ({ ...current, page }));
  }

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-6">
        <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
          Finanzas &amp; Cumplimiento Fiscal
        </span>
        <h1 className="mt-1 text-2xl font-black text-slate-900">
          Auditoría de Pagos y Facturación SAT
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Consulta en &lt;1 segundo de la evidencia de cobros, historial
          inmutable de transacciones PayKlik, facturación FEL con la SAT y
          conciliación con el ERP AS/400.
        </p>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <form
          onSubmit={handleSearch}
          className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-[1fr_1fr_1fr_1.3fr_1fr_1fr_auto_auto]"
        >
          <label className="text-xs font-semibold text-slate-600">
            Canal
            <select
              value={channelInput}
              onChange={(event) =>
                setChannelInput(event.target.value as PaymentAuditChannel | '')
              }
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-emerald-300 focus:outline-none focus:ring-2 focus:ring-emerald-100"
            >
              <option value="">Todos</option>
              {AUDIT_CHANNELS.map((channel) => (
                <option key={channel} value={channel}>
                  {AUDIT_CHANNEL_LABELS[channel]}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-600">
            Tipo
            <select
              value={kindInput}
              onChange={(event) =>
                setKindInput(event.target.value as PaymentAuditKind | '')
              }
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-emerald-300 focus:outline-none focus:ring-2 focus:ring-emerald-100"
            >
              <option value="">Todos</option>
              {AUDIT_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {AUDIT_KIND_LABELS[kind]}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-600">
            Resultado
            <select
              value={resultInput}
              onChange={(event) =>
                setResultInput(event.target.value as PaymentAuditResult | '')
              }
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-emerald-300 focus:outline-none focus:ring-2 focus:ring-emerald-100"
            >
              <option value="">Todos</option>
              {AUDIT_RESULTS.map((result) => (
                <option key={result} value={result}>
                  {AUDIT_RESULT_LABELS[result]}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-600">
            Número de orden
            <input
              type="text"
              maxLength={32}
              value={orderNumberInput}
              onChange={(event) => setOrderNumberInput(event.target.value)}
              placeholder="Ej. ORD-20260920-ABCD12"
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-emerald-300 focus:outline-none focus:ring-2 focus:ring-emerald-100"
            />
          </label>
          <label className="text-xs font-semibold text-slate-600">
            Desde (hora local)
            <input
              type="date"
              max={createdThroughInput || undefined}
              value={createdFromInput}
              onChange={(event) => setCreatedFromInput(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-emerald-300 focus:outline-none focus:ring-2 focus:ring-emerald-100"
            />
          </label>
          <label className="text-xs font-semibold text-slate-600">
            Hasta (incl., hora local)
            <input
              type="date"
              min={createdFromInput || undefined}
              value={createdThroughInput}
              onChange={(event) => setCreatedThroughInput(event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-emerald-300 focus:outline-none focus:ring-2 focus:ring-emerald-100"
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
            <h2 className="text-base font-bold text-slate-900">
              Log de Auditoría Inmutable
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Cumplimiento normativo PCI: no se almacenan números completos de
              tarjeta ni CVV. {meta.totalItems} resultado
              {meta.totalItems === 1 ? '' : 's'}.
            </p>
          </div>
          <div className="flex items-center gap-3">
            {isFetching && (
              <span className="text-xs text-slate-400">Actualizando…</span>
            )}
            <button
              type="button"
              onClick={() => void refetch()}
              disabled={isFetching}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              Actualizar
            </button>
          </div>
        </div>

        {meta.pageLimitReached && (
          <p className="border-b border-amber-200 bg-amber-50 px-5 py-3 text-xs text-amber-800">
            El desplazamiento está limitado a 100,000 filas por eficiencia. Usa
            los filtros para acotar los resultados.
          </p>
        )}

        {isLoading ? (
          <div className="space-y-3 p-5" aria-label="Cargando auditoría">
            <div className="h-8 animate-pulse rounded-lg bg-slate-100" />
            <div className="h-12 animate-pulse rounded-lg bg-slate-100" />
            <div className="h-12 animate-pulse rounded-lg bg-slate-100" />
            <div className="h-12 animate-pulse rounded-lg bg-slate-100" />
          </div>
        ) : error && entries.length === 0 ? (
          <p
            role="alert"
            className="px-5 py-12 text-center text-sm font-semibold text-rose-700"
          >
            {error}
          </p>
        ) : entries.length === 0 ? (
          <p className="px-5 py-12 text-center text-sm text-slate-400 italic">
            No hay transacciones recientes en el log
          </p>
        ) : (
          <PaymentAuditTable entries={entries} />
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
