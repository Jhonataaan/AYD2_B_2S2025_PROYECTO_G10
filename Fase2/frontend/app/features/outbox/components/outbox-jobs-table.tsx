'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { OutboxJobSummary } from '../model/outbox.types';
import { formatOutboxDate } from './outbox-date';
import { OutboxAttemptHistory } from './outbox-attempt-history';
import { OutboxStatusBadge } from './outbox-status-badge';

export function OutboxJobsTable({ jobs }: { jobs: OutboxJobSummary[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-285 text-left text-xs">
        <caption className="sr-only">
          Trabajos Outbox con estado, intentos y fechas técnicas
        </caption>
        <thead className="border-b border-slate-100 bg-slate-50/70 text-[10px] uppercase tracking-wider text-slate-500">
          <tr>
            <th className="px-4 py-3 font-bold">Creado</th>
            <th className="px-4 py-3 font-bold">Trabajo</th>
            <th className="px-4 py-3 font-bold">Agregado</th>
            <th className="px-4 py-3 font-bold">Estado</th>
            <th className="px-4 py-3 font-bold">Intentos</th>
            <th className="px-4 py-3 font-bold">Próximo intento</th>
            <th className="px-4 py-3 font-bold">Último código</th>
            <th className="px-4 py-3 font-bold">Acciones</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-50">
          {jobs.map((job) => (
            <OutboxJobRow key={job.id} job={job} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function OutboxJobRow({ job }: { job: OutboxJobSummary }) {
  const [isExpanded, setIsExpanded] = useState(false);
  const historyId = `outbox-attempt-history-${job.id}`;

  return (
    <>
      <tr className="align-top text-slate-700 hover:bg-slate-50/70">
        <td className="whitespace-nowrap px-4 py-3 text-slate-500">
          {formatOutboxDate(job.createdAt)}
        </td>
        <td className="px-4 py-3">
          <p className="font-semibold text-slate-900">{job.jobType}</p>
          <p className="mt-0.5 font-mono text-[10px] text-slate-400">
            {job.id}
          </p>
        </td>
        <td className="px-4 py-3">
          <p className="font-medium text-slate-800">{job.aggregateType}</p>
          <p className="mt-0.5 font-mono text-[10px] text-slate-500">
            {job.aggregateId}
          </p>
        </td>
        <td className="px-4 py-3">
          <OutboxStatusBadge status={job.status} />
        </td>
        <td className="px-4 py-3 text-center font-mono">{job.attemptCount}</td>
        <td className="whitespace-nowrap px-4 py-3 text-slate-500">
          {formatOutboxDate(job.nextAttemptAt)}
        </td>
        <td className="max-w-56 wrap-break-word px-4 py-3 font-mono text-[10px] text-slate-500">
          {job.lastErrorSanitized ?? '—'}
        </td>
        <td className="px-4 py-3">
          <div className="flex flex-col items-start gap-2">
            <Link
              href={`/admin/outbox/${job.id}`}
              className="whitespace-nowrap font-semibold text-rose-700 hover:underline"
            >
              Ver detalle
            </Link>
            <button
              type="button"
              aria-expanded={isExpanded}
              aria-controls={isExpanded ? historyId : undefined}
              onClick={() => setIsExpanded((expanded) => !expanded)}
              className="whitespace-nowrap rounded-lg border border-slate-200 px-3 py-1.5 text-[10px] font-semibold text-slate-700 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
            >
              {isExpanded ? 'Ocultar historial' : 'Ver intentos'}
            </button>
          </div>
        </td>
      </tr>
      {isExpanded && (
        <tr>
          <td colSpan={8} className="bg-slate-50/60 px-5 py-4">
            <OutboxAttemptHistory id={historyId} jobId={job.id} />
          </td>
        </tr>
      )}
    </>
  );
}
