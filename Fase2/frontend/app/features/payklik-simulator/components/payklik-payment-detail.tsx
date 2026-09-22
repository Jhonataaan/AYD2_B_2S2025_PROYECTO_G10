import type { PayklikPaymentRecord } from '../model/payklik-simulator.types';
import { formatMoney, formatTimestamp } from './payklik-format';
import { PaymentStatusBadge } from './payklik-payments-table';

interface PayklikPaymentDetailProps {
  payment: PayklikPaymentRecord | null;
  isLoading: boolean;
  error: string | null;
  onClose: () => void;
}

export function PayklikPaymentDetail({
  payment,
  isLoading,
  error,
  onClose,
}: PayklikPaymentDetailProps) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Detalle de la operación
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Datos técnicos del simulador. Por seguridad no existe ningún campo con
            PAN, CVV ni token de pago.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
        >
          Cerrar detalle
        </button>
      </div>

      {error ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-700">
          {error}
        </div>
      ) : isLoading || !payment ? (
        <p className="py-6 text-center text-xs text-slate-400">
          Cargando detalle…
        </p>
      ) : (
        <div className="space-y-5">
          <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
            <DetailItem label="Estado">
              <PaymentStatusBadge status={payment.status} />
            </DetailItem>
            <DetailItem label="Monto">
              {formatMoney(payment.amountMinor, payment.currency)}
            </DetailItem>
            <DetailItem label="Reembolsado">
              {formatMoney(payment.refundedAmountMinor, payment.currency)}
            </DetailItem>
            <DetailItem label="Referencia" mono>
              {payment.reference}
            </DetailItem>
            <DetailItem label="Autorización ficticia" mono>
              {payment.authorizationCode ?? '—'}
            </DetailItem>
            <DetailItem label="Código de fallo" mono>
              {payment.failureCode ?? '—'}
            </DetailItem>
            <DetailItem label="Orden" mono>
              {payment.orderId}
            </DetailItem>
            <DetailItem label="Idempotency key" mono>
              {payment.idempotencyKey}
            </DetailItem>
            <DetailItem label="Método">{payment.method}</DetailItem>
            <DetailItem label="Creado">
              {formatTimestamp(payment.createdAt)}
            </DetailItem>
            <DetailItem label="Actualizado">
              {formatTimestamp(payment.updatedAt)}
            </DetailItem>
          </dl>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Reembolsos ({payment.refunds.length})
            </h3>
            {payment.refunds.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                Esta operación no tiene reembolsos.
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-100 text-xs">
                {payment.refunds.map((refund) => (
                  <li
                    key={refund.refundId}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                  >
                    <span className="font-mono text-[11px] font-semibold text-slate-800">
                      {refund.reference}
                    </span>
                    <span className="break-all font-mono text-[10px] text-slate-500">
                      {refund.idempotencyKey}
                    </span>
                    <span className="text-slate-700">
                      {formatMoney(refund.amountMinor, refund.currency)}
                    </span>
                    <span className="text-slate-500">
                      {formatTimestamp(refund.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function DetailItem({
  label,
  mono = false,
  children,
}: {
  label: string;
  mono?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl bg-slate-50 px-3 py-2">
      <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
        {label}
      </dt>
      <dd
        className={`mt-1 break-all text-slate-800 ${
          mono ? 'font-mono text-[11px]' : 'text-xs font-semibold'
        }`}
      >
        {children}
      </dd>
    </div>
  );
}
