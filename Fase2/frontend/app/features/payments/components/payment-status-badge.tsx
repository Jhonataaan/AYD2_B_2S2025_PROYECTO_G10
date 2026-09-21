import type { PaymentStatus } from '../model/payment.types';
import { PAYMENT_STATUS_LABELS } from '../lib/payment-view';

const STYLES: Record<PaymentStatus, string> = {
  PENDING: 'border-amber-200 bg-amber-50 text-amber-800',
  APPROVED: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  REJECTED: 'border-rose-200 bg-rose-50 text-rose-800',
  UNKNOWN: 'border-orange-200 bg-orange-50 text-orange-800',
  REFUND_PENDING: 'border-sky-200 bg-sky-50 text-sky-800',
  REFUNDED: 'border-slate-200 bg-slate-50 text-slate-800',
};

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium ${STYLES[status]}`}
    >
      <span className="mr-1.5 h-1.5 w-1.5 rounded-full bg-current opacity-70" />
      {PAYMENT_STATUS_LABELS[status]}
    </span>
  );
}
