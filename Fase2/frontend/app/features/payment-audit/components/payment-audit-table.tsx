import Link from 'next/link';
import type { PaymentAuditEntry } from '../model/payment-audit.types';
import {
  AUDIT_CHANNEL_LABELS,
  AUDIT_KIND_LABELS,
  formatAuditDate,
} from '../lib/payment-audit-view';
import { PaymentAuditResultBadge } from './payment-audit-result-badge';

export function PaymentAuditTable({
  entries,
}: {
  entries: PaymentAuditEntry[];
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-260 text-left text-xs text-slate-600">
        <caption className="sr-only">
          Bitácora de intentos de cobro y reembolso, con orden, canal, fecha y
          resultado
        </caption>
        <thead className="bg-slate-50 font-semibold text-slate-900">
          <tr>
            <th className="p-3">Fecha</th>
            <th className="p-3">Canal</th>
            <th className="p-3">Referencia / Orden</th>
            <th className="p-3">Tipo</th>
            <th className="p-3">Monto</th>
            <th className="p-3">Resultado</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {entries.map((entry) => (
            <tr key={entry.attemptId} className="align-top hover:bg-slate-50/70">
              <td className="whitespace-nowrap p-3 text-slate-500">
                {formatAuditDate(entry.createdAt)}
              </td>
              <td className="p-3">{AUDIT_CHANNEL_LABELS[entry.channel]}</td>
              <td className="p-3">
                <Link
                  href={`/orders/${entry.orderId}`}
                  className="font-semibold text-slate-900 underline-offset-2 hover:underline"
                >
                  {entry.orderNumber}
                </Link>
                {entry.reference && (
                  <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                    {entry.reference}
                  </p>
                )}
              </td>
              <td className="p-3">{AUDIT_KIND_LABELS[entry.kind]}</td>
              <td className="whitespace-nowrap p-3 font-mono font-semibold text-slate-900">
                {entry.amountFormatted}
              </td>
              <td className="p-3">
                <PaymentAuditResultBadge result={entry.result} />
                {entry.errorCode && (
                  <p className="mt-1 text-[10px] text-slate-400">
                    {entry.errorCode}
                  </p>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
