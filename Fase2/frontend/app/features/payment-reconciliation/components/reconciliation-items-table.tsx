import Link from 'next/link';
import { PaymentStatusBadge } from '../../payments/components/payment-status-badge';
import type { ReconciliationItem } from '../model/payment-reconciliation.types';
import {
  formatReconciliationAge,
  formatReconciliationDate,
} from '../lib/reconciliation-view';

const JOB_STATUS_LABELS: Record<string, string> = {
  PENDING: 'En cola',
  PROCESSING: 'Consultando',
  RETRY_SCHEDULED: 'Reintento programado',
  SUCCESS: 'Completado',
  DEAD_LETTER: 'Reintentos agotados',
};

const ERROR_LABELS: Record<string, string> = {
  PROVIDER_TIMEOUT: 'La pasarela no respondió a tiempo',
  PROVIDER_UNAVAILABLE: 'Pasarela no disponible',
  PROVIDER_INVALID_RESPONSE: 'Respuesta incoherente de la pasarela',
  PAYMENT_TOKEN_UNAVAILABLE: 'Sin alias de tarjeta para reintentar',
  UNEXPECTED_ERROR: 'Error inesperado',
};

function describeError(code: string | null): string {
  if (!code) return '—';
  return ERROR_LABELS[code] ?? code;
}

export function ReconciliationItemsTable({
  items,
  pendingPaymentId,
  onReconcile,
}: {
  items: ReconciliationItem[];
  pendingPaymentId: string | null;
  onReconcile: (paymentId: string) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-260 text-left text-xs">
        <caption className="sr-only">
          Cobros pendientes de conciliar con su trabajo de contingencia
        </caption>
        <thead className="border-b border-slate-100 bg-slate-50/70 text-[10px] uppercase tracking-wider text-slate-500">
          <tr>
            <th className="px-4 py-3 font-bold">Orden</th>
            <th className="px-4 py-3 font-bold">Monto</th>
            <th className="px-4 py-3 font-bold">Estado</th>
            <th className="px-4 py-3 font-bold">Sin resolver hace</th>
            <th className="px-4 py-3 font-bold">Último resultado</th>
            <th className="px-4 py-3 font-bold">Cola de contingencia</th>
            <th className="px-4 py-3 font-bold">Acción</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-50">
          {items.map((item) => (
            <tr
              key={item.paymentId}
              className={`align-top text-slate-700 hover:bg-slate-50/70 ${
                item.needsAttention ? 'bg-rose-50/40' : ''
              }`}
            >
              <td className="px-4 py-3">
                <Link
                  href={`/orders/${item.orderId}`}
                  className="font-semibold text-slate-900 underline-offset-2 hover:underline"
                >
                  {item.orderNumber}
                </Link>
                <p className="mt-0.5 text-[10px] text-slate-400">
                  {item.channel} · {formatReconciliationDate(item.createdAt)}
                </p>
              </td>
              <td className="whitespace-nowrap px-4 py-3 font-mono font-semibold text-slate-900">
                {item.amountFormatted}
              </td>
              <td className="px-4 py-3">
                <PaymentStatusBadge status={item.status} />
              </td>
              <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                {formatReconciliationAge(item.ageSeconds)}
              </td>
              <td className="px-4 py-3 text-slate-600">
                {describeError(item.lastErrorCode)}
              </td>
              <td className="px-4 py-3">
                {item.job ? (
                  <>
                    <span
                      className={`inline-flex whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                        item.needsAttention
                          ? 'border-rose-200 bg-rose-50 text-rose-700'
                          : 'border-slate-200 bg-slate-50 text-slate-700'
                      }`}
                    >
                      {JOB_STATUS_LABELS[item.job.status] ?? item.job.status}
                    </span>
                    <p className="mt-1 text-[10px] text-slate-500">
                      {item.job.attemptCount} intento
                      {item.job.attemptCount === 1 ? '' : 's'}
                    </p>
                  </>
                ) : (
                  <span className="text-[10px] text-slate-400">
                    Aún sin encolar
                  </span>
                )}
              </td>
              <td className="px-4 py-3">
                <button
                  type="button"
                  onClick={() => onReconcile(item.paymentId)}
                  disabled={pendingPaymentId !== null}
                  className="rounded-lg border border-emerald-200 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-50 disabled:opacity-50"
                >
                  {pendingPaymentId === item.paymentId
                    ? 'Consultando…'
                    : 'Reconciliar ahora'}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
