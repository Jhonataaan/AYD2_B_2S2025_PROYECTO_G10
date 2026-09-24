'use client';

import Link from 'next/link';
import { useOutboxJobDetail } from '../hooks/use-outbox-job-detail';
import { OutboxAttemptHistory } from './outbox-attempt-history';
import { formatOutboxDate } from './outbox-date';
import { OutboxStatusBadge } from './outbox-status-badge';
import { OutboxReprocessAction } from './outbox-reprocess-action';

export function OutboxJobDetailPanel({ jobId }: { jobId: string }) {
  const { job, isLoading, isFetching, error, refetch } =
    useOutboxJobDetail(jobId);
  const safePayloadJson = job?.payload
    ? JSON.stringify(job.payload, null, 2)
    : null;

  if (isLoading) {
    return (
      <div className="space-y-4" role="status" aria-busy="true">
        <span className="sr-only">Cargando detalle del trabajo</span>
        <div className="h-32 animate-pulse rounded-2xl bg-slate-100" />
        <div className="h-48 animate-pulse rounded-2xl bg-slate-100" />
        <div className="h-36 animate-pulse rounded-2xl bg-slate-100" />
      </div>
    );
  }

  if (error || !job) {
    return (
      <div className="space-y-4">
        <Header />
        <section
          role="alert"
          className="rounded-2xl border border-rose-200 bg-white px-5 py-12 text-center text-sm font-semibold text-rose-700"
        >
          No se pudo cargar el trabajo. Puede que no exista o que tu sesión no
          tenga acceso.
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-rose-200 bg-rose-50/50 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Link
              href="/admin/outbox"
              className="text-xs font-semibold text-rose-700 hover:underline"
            >
              ← Volver al listado de Outbox
            </Link>
            <p className="mt-3 text-xs font-bold uppercase tracking-wider text-rose-700">
              Administración Técnica &amp; QA
            </p>
            <h1 className="mt-1 text-2xl font-black text-slate-900">
              Detalle del trabajo Outbox
            </h1>
            <p className="mt-1 font-mono text-xs text-slate-500">{job.id}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <OutboxStatusBadge status={job.status} />
            <OutboxReprocessAction
              jobId={job.id}
              enabled={job.status === 'DEAD_LETTER'}
            />
            <button
              type="button"
              onClick={() => void refetch()}
              disabled={isFetching}
              className="rounded-xl border border-rose-200 bg-white px-4 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-50 disabled:opacity-50"
            >
              {isFetching ? 'Actualizando…' : 'Actualizar'}
            </button>
            <Link
              href="/system/health"
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Diagnóstico del sistema
            </Link>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Resumen técnico</h2>
          <p className="mt-0.5 text-xs text-slate-500">{job.jobType}</p>
        </div>
        <dl className="mt-4 grid grid-cols-1 gap-4 text-xs sm:grid-cols-2 xl:grid-cols-4">
          <DetailField label="Tipo de trabajo" value={job.jobType} />
          <DetailField
            label="Agregado"
            value={`${job.aggregateType} · ${job.aggregateId}`}
          />
          <DetailField label="Intentos registrados" value={job.attemptCount} />
          <DetailField
            label="Próxima ejecución"
            value={formatOutboxDate(job.nextAttemptAt)}
          />
          <DetailField label="Creado" value={formatOutboxDate(job.createdAt)} />
          <DetailField
            label="Actualizado"
            value={formatOutboxDate(job.updatedAt)}
          />
          <DetailField
            label="Procesado"
            value={formatOutboxDate(job.processedAt)}
          />
          <DetailField
            label="Vencimiento del lease"
            value={formatOutboxDate(job.leaseExpiresAt)}
          />
          <DetailField
            label="Correlation ID"
            value={job.correlationId ?? '—'}
          />
        </dl>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Payload · versión {job.payloadVersion}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {safePayloadJson
                ? 'Vista limitada a los campos permitidos para este tipo y versión.'
                : 'No existe una proyección segura para este tipo de trabajo y versión.'}
            </p>
          </div>
          <span
            className={`rounded-full border px-2 py-1 text-[10px] font-semibold ${
              safePayloadJson
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-amber-200 bg-amber-50 text-amber-800'
            }`}
          >
            {safePayloadJson ? 'Contenido sanitizado' : 'Contenido oculto'}
          </span>
        </div>
        {safePayloadJson ? (
          <pre
            aria-label="Payload sanitizado"
            className="mt-4 max-h-96 overflow-auto rounded-xl bg-slate-950 p-4 text-xs leading-relaxed text-slate-100"
          >
            {safePayloadJson}
          </pre>
        ) : (
          <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
            El contenido permanece oculto porque no hay una proyección segura
            válida para esta combinación de tipo, versión y datos.
          </p>
        )}
      </section>

      {job.lastErrorSanitized && (
        <section className="rounded-2xl border border-rose-200 bg-rose-50/50 p-5">
          <h2 className="text-sm font-bold text-rose-800">
            Último error sanitizado
          </h2>
          <p className="mt-2 wrap-break-word font-mono text-xs text-rose-700">
            {job.lastErrorSanitized}
          </p>
        </section>
      )}

      <OutboxAttemptHistory
        id={`outbox-attempt-history-${job.id}`}
        jobId={job.id}
      />
    </div>
  );
}

function Header() {
  return (
    <section className="rounded-2xl border border-rose-200 bg-rose-50/50 p-6">
      <Link
        href="/admin/outbox"
        className="text-xs font-semibold text-rose-700 hover:underline"
      >
        ← Volver al listado de Outbox
      </Link>
      <h1 className="mt-3 text-2xl font-black text-slate-900">
        Detalle del trabajo Outbox
      </h1>
    </section>
  );
}

function DetailField({
  label,
  value,
}: {
  label: string;
  value: string | number;
}) {
  return (
    <div className="min-w-0">
      <dt className="font-semibold text-slate-500">{label}</dt>
      <dd className="mt-1 wrap-break-word text-slate-800">{value}</dd>
    </div>
  );
}
