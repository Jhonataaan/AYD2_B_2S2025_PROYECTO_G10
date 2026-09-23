'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useReconcilePayment } from '../hooks/use-reconcile-payment';
import { useReconciliationOverview } from '../hooks/use-reconciliation-overview';
import { describeManualResult } from '../lib/reconciliation-view';
import { ReconciliationHistory } from './reconciliation-history';
import { ReconciliationItemsTable } from './reconciliation-items-table';
import { ReconciliationSummaryCards } from './reconciliation-summary';

const NOTICE_STYLES = {
  success: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  warning: 'border-amber-200 bg-amber-50 text-amber-800',
  info: 'border-slate-200 bg-slate-50 text-slate-700',
} as const;

export function ReconciliationPanel() {
  const { overview, isLoading, isFetching, error, refetch } =
    useReconciliationOverview();
  const { reconcile, pendingPaymentId, error: actionError, resetError } =
    useReconcilePayment();
  const [notice, setNotice] = useState<{
    message: string;
    tone: keyof typeof NOTICE_STYLES;
  } | null>(null);

  async function handleReconcile(paymentId: string) {
    setNotice(null);
    resetError();
    try {
      const result = await reconcile(paymentId);
      setNotice(describeManualResult(result.outcome));
    } catch {
      // El mensaje de error se muestra desde el hook.
    }
  }

  const items = overview?.items ?? [];

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
              Finanzas &amp; Cumplimiento Fiscal
            </span>
            <h1 className="mt-1 text-2xl font-black text-slate-900">
              Conciliación de pagos
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-slate-600">
              Cobros cuyo resultado quedó desconocido por una demora o caída de
              PayKlik. Cada uno espera en la cola de contingencia y se concilia
              con la pasarela usando su misma llave, sin cobrar dos veces ni
              perder la venta.
            </p>
          </div>
          <Link
            href="/finance/audit"
            className="rounded-xl border border-emerald-200 bg-white px-4 py-2 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-50"
          >
            Ver auditoría de pagos →
          </Link>
        </div>
      </section>

      <ReconciliationSummaryCards
        summary={overview?.summary}
        isLoading={isLoading}
      />

      {notice && (
        <p
          role="status"
          className={`rounded-xl border px-4 py-3 text-xs font-semibold ${NOTICE_STYLES[notice.tone]}`}
        >
          {notice.message}
        </p>
      )}
      {actionError && (
        <p
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700"
        >
          {actionError}
        </p>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Cobros pendientes de conciliar
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {items.length} cobro{items.length === 1 ? '' : 's'} sin
              resultado definitivo · se actualiza cada 15 s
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

        {isLoading ? (
          <div className="space-y-3 p-5" aria-label="Cargando cobros">
            <div className="h-8 animate-pulse rounded-lg bg-slate-100" />
            <div className="h-12 animate-pulse rounded-lg bg-slate-100" />
            <div className="h-12 animate-pulse rounded-lg bg-slate-100" />
          </div>
        ) : error && !overview ? (
          <p
            role="alert"
            className="px-5 py-12 text-center text-sm font-semibold text-rose-700"
          >
            {error}
          </p>
        ) : items.length === 0 ? (
          <p className="px-5 py-12 text-center text-sm text-slate-400">
            No hay cobros pendientes de conciliar. Todo está al día.
          </p>
        ) : (
          <ReconciliationItemsTable
            items={items}
            pendingPaymentId={pendingPaymentId ?? null}
            onReconcile={(paymentId) => void handleReconcile(paymentId)}
          />
        )}
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-sm font-bold text-slate-900">
            Últimas conciliaciones
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Bitácora de consultas a la pasarela. Nunca incluye datos de tarjeta.
          </p>
        </div>
        <ReconciliationHistory entries={overview?.history ?? []} />
      </section>
    </div>
  );
}
