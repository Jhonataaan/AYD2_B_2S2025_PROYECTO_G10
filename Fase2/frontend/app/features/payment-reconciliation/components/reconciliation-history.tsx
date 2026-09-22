import Link from 'next/link';
import { PaymentStatusBadge } from '../../payments/components/payment-status-badge';
import type { ReconciliationEntry } from '../model/payment-reconciliation.types';
import {
  OUTCOME_LABELS,
  OUTCOME_STYLES,
  TRIGGER_LABELS,
  formatReconciliationDate,
} from '../lib/reconciliation-view';

export function ReconciliationHistory({
  entries,
}: {
  entries: ReconciliationEntry[];
}) {
  if (entries.length === 0) {
    return (
      <p className="px-5 py-10 text-center text-sm text-slate-400">
        Aún no se han registrado conciliaciones.
      </p>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-200 text-left text-xs">
        <caption className="sr-only">
          Últimas conciliaciones de cobros con la pasarela
        </caption>
        <thead className="border-b border-slate-100 bg-slate-50/70 text-[10px] uppercase tracking-wider text-slate-500">
          <tr>
            <th className="px-4 py-3 font-bold">Fecha</th>
            <th className="px-4 py-3 font-bold">Orden</th>
            <th className="px-4 py-3 font-bold">Origen</th>
            <th className="px-4 py-3 font-bold">Resultado</th>
            <th className="px-4 py-3 font-bold">Estado final</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-50">
          {entries.map((entry) => (
            <tr key={entry.id} className="text-slate-700 hover:bg-slate-50/70">
              <td className="whitespace-nowrap px-4 py-3 text-slate-500">
                {formatReconciliationDate(entry.createdAt)}
              </td>
              <td className="px-4 py-3">
                <Link
                  href={`/orders/${entry.orderId}`}
                  className="font-semibold text-slate-900 underline-offset-2 hover:underline"
                >
                  {entry.orderNumber}
                </Link>
              </td>
              <td className="px-4 py-3">{TRIGGER_LABELS[entry.trigger]}</td>
              <td className="px-4 py-3">
                <span
                  className={`inline-flex whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-semibold ${OUTCOME_STYLES[entry.outcome]}`}
                >
                  {OUTCOME_LABELS[entry.outcome]}
                </span>
              </td>
              <td className="px-4 py-3">
                <PaymentStatusBadge status={entry.newStatus} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
