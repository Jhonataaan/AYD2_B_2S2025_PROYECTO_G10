import { apiClient } from '../../../shared/http/api-client';
import type {
  PaymentAuditFilters,
  PaymentAuditPage,
} from '../model/payment-audit.types';

export async function fetchPaymentAuditLog(
  filters: PaymentAuditFilters,
): Promise<PaymentAuditPage> {
  const { data } = await apiClient.get<PaymentAuditPage>(
    '/finance/audit/payments',
    { params: filters },
  );
  return data;
}
