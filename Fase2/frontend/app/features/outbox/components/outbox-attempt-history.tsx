'use client';

import type { OutboxJobAttemptSummary } from '../model/outbox.types';
import { useOutboxJobAttempts } from '../hooks/use-outbox-job-attempts';
import { formatOutboxDate } from './outbox-date';
import { OutboxStatusBadge } from './outbox-status-badge';

export function OutboxAttemptHistory({
  id,
  jobId,
}: {
  id: string;
  jobId: string;
}) {
  const { attempts, isLoading, isFetching, error, refetch } =
    useOutboxJobAttempts(jobId, true);

  return (
    <section
      id={id}
      aria-label="Historial de intentos"
      className="space-y-3 rounded-xl border border-slate-200 bg-white p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-xs font-bold text-slate-900">
            Historial de intentos
          </h3>
          <p className="mt-0.5 text-[10px] text-slate-500">
            Orden cronológico. Solo se muestran el estado y los datos técnicos
            sanitizados.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refetch()}
          disabled={isFetching}
          className="rounded-lg border border-slate-200 px-3 py-1.5 text-[10px] font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
        >
          {isFetching ? 'Actualizando…' : 'Actualizar historial'}
        </button>
      </div>

      {error && attempts.length > 0 && (
        <p role="alert" className="text-xs font-semibold text-rose-700">
          No se pudo actualizar. Se muestran los últimos intentos disponibles.
        </p>
      )}

      {isLoading ? (
        <div className="space-y-2" aria-label="Cargando intentos">
          <div className="h-8 animate-pulse rounded-lg bg-slate-100" />
          <div className="h-10 animate-pulse rounded-lg bg-slate-100" />
        </div>
      ) : error && attempts.length === 0 ? (
        <p role="alert" className="py-6 text-center text-xs text-rose-700">
          No se pudo cargar el historial. Verifica tu sesión o intenta de nuevo.
        </p>
      ) : attempts.length === 0 ? (
        <p className="py-6 text-center text-xs text-slate-400">
          Este trabajo aún no tiene intentos registrados.
        </p>
      ) : (
        <AttemptsTable attempts={attempts} />
      )}
    </section>
  );
}

function AttemptsTable({ attempts }: { attempts: OutboxJobAttemptSummary[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-left text-xs">
        <caption className="sr-only">Intentos de entrega del trabajo</caption>
        <thead className="border-b border-slate-100 bg-slate-50/70 text-[10px] uppercase tracking-wider text-slate-500">
          <tr>
            <th className="px-3 py-2 font-bold">N.º</th>
            <th className="px-3 py-2 font-bold">Estado</th>
            <th className="px-3 py-2 font-bold">Inicio</th>
            <th className="px-3 py-2 font-bold">Finalización</th>
            <th className="px-3 py-2 font-bold">Código de error</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-50">
          {attempts.map((attempt) => (
            <tr
              key={attempt.attemptNumber}
              className="align-top text-slate-700"
            >
              <td className="px-3 py-2 font-mono">{attempt.attemptNumber}</td>
              <td className="px-3 py-2">
                <OutboxStatusBadge status={attempt.status} />
              </td>
              <td className="whitespace-nowrap px-3 py-2 text-slate-500">
                {formatOutboxDate(attempt.startedAt)}
              </td>
              <td className="whitespace-nowrap px-3 py-2 text-slate-500">
                {formatOutboxDate(attempt.finishedAt)}
              </td>
              <td className="max-w-64 break-words px-3 py-2 font-mono text-[10px] text-slate-500">
                {attempt.errorSanitized ?? '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
