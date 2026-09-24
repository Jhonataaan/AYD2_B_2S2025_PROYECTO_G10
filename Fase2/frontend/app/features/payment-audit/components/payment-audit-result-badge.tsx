import type { PaymentAuditResult } from '../model/payment-audit.types';
import { AUDIT_RESULT_LABELS, AUDIT_RESULT_STYLES } from '../lib/payment-audit-view';

export function PaymentAuditResultBadge({
  result,
}: {
  result: PaymentAuditResult;
}) {
  return (
    <span
      className={`inline-flex whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium ${AUDIT_RESULT_STYLES[result]}`}
    >
      <span className="mr-1.5 h-1.5 w-1.5 rounded-full bg-current opacity-70" />
      {AUDIT_RESULT_LABELS[result]}
    </span>
  );
}
