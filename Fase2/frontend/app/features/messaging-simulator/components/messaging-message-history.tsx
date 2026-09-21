import type {
  MessagingMessageRecord,
  PaginatedMessagingMessages,
} from '../model/messaging-simulator.types';

interface MessagingMessageHistoryProps {
  messages: MessagingMessageRecord[];
  meta: PaginatedMessagingMessages['meta'];
  page: number;
  isLoading: boolean;
  isFetching: boolean;
  error: string | null;
  onPageChange: (page: number) => void;
}

export function MessagingMessageHistory({
  messages,
  meta,
  page,
  isLoading,
  isFetching,
  error,
  onPageChange,
}: MessagingMessageHistoryProps) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Mensajes recibidos por el simulador
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Historial paginado con llaves de idempotencia, intentos y errores
            sanitizados; no incluye destinatarios ni variables.
          </p>
        </div>
        {isFetching && !isLoading && (
          <span className="text-xs text-slate-400">Actualizando…</span>
        )}
      </div>

      {error ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
          {error}
        </div>
      ) : isLoading ? (
        <p className="py-10 text-center text-xs text-slate-400">
          Cargando historial…
        </p>
      ) : messages.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-5 py-10 text-center text-xs text-slate-500">
          El simulador aún no ha recibido mensajes.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-left text-xs">
            <thead className="border-b border-slate-200 text-[10px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-3 py-2 font-bold">Creado</th>
                <th className="px-3 py-2 font-bold">Canal / plantilla</th>
                <th className="px-3 py-2 font-bold">Estado</th>
                <th className="px-3 py-2 font-bold">Intentos</th>
                <th className="px-3 py-2 font-bold">Idempotency key</th>
                <th className="px-3 py-2 font-bold">Errores</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {messages.map((message) => (
                <tr key={message.messageId}>
                  <td className="whitespace-nowrap px-3 py-3 text-slate-500">
                    {formatTimestamp(message.createdAt)}
                  </td>
                  <td className="px-3 py-3">
                    <span className="font-semibold text-slate-800">
                      {message.channel}
                    </span>
                    <span className="mt-1 block break-all text-slate-500">
                      {message.template}
                    </span>
                  </td>
                  <td className="px-3 py-3">
                    <MessageStatus status={message.status} />
                  </td>
                  <td className="px-3 py-3 text-slate-700">
                    {message.attempts}
                  </td>
                  <td className="max-w-64 break-all px-3 py-3 font-mono text-[10px] text-slate-600">
                    {message.idempotencyKey}
                  </td>
                  <td className="px-3 py-3 text-slate-600">
                    {message.sanitizedErrors.length > 0
                      ? message.sanitizedErrors.join(', ')
                      : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!error && meta.totalPages > 1 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <p className="text-xs text-slate-500">
            Página {meta.page} de {meta.totalPages} · {meta.total} mensajes
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onPageChange(Math.max(1, page - 1))}
              disabled={page <= 1 || isFetching}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Anterior
            </button>
            <button
              type="button"
              onClick={() => onPageChange(Math.min(meta.totalPages, page + 1))}
              disabled={page >= meta.totalPages || isFetching}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Siguiente
            </button>
          </div>
        </div>
      )}
      <p className="mt-3 text-[11px] text-slate-500">
        SENT indica aceptación del simulador, no confirmación de entrega o lectura.
      </p>
    </section>
  );
}

function MessageStatus({ status }: { status: MessagingMessageRecord['status'] }) {
  const accepted = status === 'SENT';
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
        accepted ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
      }`}
    >
      {accepted ? 'Aceptada' : 'Fallida'}
    </span>
  );
}

function formatTimestamp(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat('es-GT', {
        dateStyle: 'short',
        timeStyle: 'short',
      }).format(date);
}
