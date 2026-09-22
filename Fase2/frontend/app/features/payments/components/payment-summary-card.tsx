'use client';

import Link from 'next/link';
import type { OrderDto } from '../../../orders/types';
import { useOrderPayments } from '../hooks/use-order-payments';
import { PaymentStatusBadge } from './payment-status-badge';

const METHOD_LABELS = {
  CARD: 'Tarjeta tokenizada',
  BANK_TRANSFER: 'Transferencia bancaria',
  DIGITAL_WALLET: 'Billetera digital',
} as const;

interface PaymentSummaryCardProps {
  order: OrderDto;
  /** Solo el cliente dueño ve la acción de pagar; soporte consulta en solo lectura. */
  canPay: boolean;
}

export function PaymentSummaryCard({ order, canPay }: PaymentSummaryCardProps) {
  const { payments, isLoading, error } = useOrderPayments(order.id);
  const latest = payments[0] ?? null;
  const isPayable = order.status === 'PENDING_PAYMENT' && canPay;
  const hasBlockingPayment =
    latest?.status === 'UNKNOWN' ||
    latest?.status === 'PENDING' ||
    latest?.status === 'APPROVED';

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-blue-100 bg-blue-50/60 p-4">
        <h4 className="text-sm font-semibold text-blue-950">
          Pago de la orden — PayKlik (proveedor ficticio)
        </h4>
        <p className="mt-1 text-xs text-blue-800">
          El monto lo calcula el servidor a partir de la orden. Nunca se almacenan
          números de tarjeta ni códigos CVV (RES-10).
        </p>
      </div>

      <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/50 p-5">
        <div className="flex items-center justify-between border-b border-slate-200 pb-2 text-sm">
          <span className="text-slate-500">Monto total a cobrar:</span>
          <span className="font-mono font-bold text-slate-900">
            {order.totalFormatted ?? `GTQ ${(order.total.amountMinor / 100).toFixed(2)}`}
          </span>
        </div>

        {isLoading ? (
          <p className="text-xs text-slate-400">Consultando el estado del pago…</p>
        ) : error ? (
          <p className="text-xs font-semibold text-rose-600">{error}</p>
        ) : latest ? (
          <>
            <div className="flex items-center justify-between border-b border-slate-200 pb-2 text-sm">
              <span className="text-slate-500">Estado del pago:</span>
              <PaymentStatusBadge status={latest.status} />
            </div>
            <div className="flex items-center justify-between border-b border-slate-200 pb-2 text-sm">
              <span className="text-slate-500">Medio de pago:</span>
              <span className="font-semibold text-slate-800">
                {METHOD_LABELS[latest.method]}
              </span>
            </div>
            {latest.reference && (
              <div className="flex items-center justify-between border-b border-slate-200 pb-2 text-sm">
                <span className="text-slate-500">Referencia:</span>
                <span className="font-mono text-xs text-slate-800">{latest.reference}</span>
              </div>
            )}
            {latest.refundedAmount.amountMinor > 0 && (
              <div className="flex items-center justify-between border-b border-slate-200 pb-2 text-sm">
                <span className="text-slate-500">Reembolsado:</span>
                <span className="font-mono text-slate-800">
                  {latest.refundedAmount.currency}{' '}
                  {(latest.refundedAmount.amountMinor / 100).toFixed(2)}
                </span>
              </div>
            )}
            {latest.failureMessage && (
              <p className="text-xs font-semibold text-rose-600">{latest.failureMessage}</p>
            )}
            {latest.status === 'UNKNOWN' && (
              <p className="text-xs text-orange-700">
                El resultado del cobro está en verificación. No se permiten nuevos
                intentos hasta conocerlo.
              </p>
            )}
          </>
        ) : (
          <p className="text-xs text-slate-500">
            Esta orden aún no tiene pagos registrados.
          </p>
        )}
      </div>

      {isPayable && (
        <div className="flex justify-end">
          <Link
            href={`/orders/${order.id}/payment`}
            className="rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white shadow-sm transition hover:bg-slate-800"
          >
            {hasBlockingPayment ? 'Ver estado del pago' : 'Pagar ahora'}
          </Link>
        </div>
      )}
    </div>
  );
}
