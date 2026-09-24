import type {
  PaginatedPayklikPayments,
  PayklikPaymentRecord,
  PayklikPaymentStatus,
} from '../model/payklik-simulator.types';
import { formatMoney, formatTimestamp } from './payklik-format';

interface PayklikPaymentsTableProps {
  payments: PayklikPaymentRecord[];
  meta: PaginatedPayklikPayments['meta'];
  page: number;
  selectedPaymentId: string | null;
  isLoading: boolean;
  isFetching: boolean;
  error: string | null;
  onPageChange: (page: number) => void;
  onSelectPayment: (paymentId: string) => void;
}

export function PayklikPaymentsTable({
  payments,
  meta,
  page,
  selectedPaymentId,
  isLoading,
  isFetching,
  error,
  onPageChange,
  onSelectPayment,
}: PayklikPaymentsTableProps) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Operaciones recibidas por el simulador
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Historial paginado con llave de idempotencia, referencia, monto y
            estado. No incluye números de tarjeta, CVV ni tokens de pago.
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
          Cargando operaciones…
        </p>
      ) : payments.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-5 py-10 text-center text-xs text-slate-500">
          El simulador aún no ha registrado cobros.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-left text-xs">
            <thead className="border-b border-slate-200 text-[10px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-3 py-2 font-bold">Creado</th>
                <th className="px-3 py-2 font-bold">Referencia</th>
                <th className="px-3 py-2 font-bold">Idempotency key</th>
                <th className="px-3 py-2 font-bold">Monto</th>
                <th className="px-3 py-2 font-bold">Estado</th>
                <th className="px-3 py-2 font-bold" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {payments.map((payment) => (
                <tr
                  key={payment.paymentId}
                  className={
                    payment.paymentId === selectedPaymentId ? 'bg-rose-50/50' : ''
                  }
                >
                  <td className="whitespace-nowrap px-3 py-3 text-slate-500">
                    {formatTimestamp(payment.createdAt)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 font-mono text-[11px] font-semibold text-slate-800">
                    {payment.reference}
                  </td>
                  <td className="max-w-64 break-all px-3 py-3 font-mono text-[10px] text-slate-600">
                    {payment.idempotencyKey}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-slate-700">
                    {formatMoney(payment.amountMinor, payment.currency)}
                  </td>
                  <td className="px-3 py-3">
                    <PaymentStatusBadge status={payment.status} />
                  </td>
                  <td className="px-3 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => onSelectPayment(payment.paymentId)}
                      className="rounded-lg border border-slate-200 px-3 py-1.5 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-50"
                    >
                      Ver detalle
                    </button>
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
            Página {meta.page} de {meta.totalPages} · {meta.total} operaciones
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
    </section>
  );
}

export function PaymentStatusBadge({ status }: { status: PayklikPaymentStatus }) {
  const styles: Record<PayklikPaymentStatus, string> = {
    APPROVED: 'bg-emerald-100 text-emerald-800',
    REJECTED: 'bg-rose-100 text-rose-800',
    REFUNDED: 'bg-sky-100 text-sky-800',
  };
  const labels: Record<PayklikPaymentStatus, string> = {
    APPROVED: 'Aprobado',
    REJECTED: 'Rechazado',
    REFUNDED: 'Reembolsado',
  };
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${styles[status]}`}
    >
      {labels[status]}
    </span>
  );
}
