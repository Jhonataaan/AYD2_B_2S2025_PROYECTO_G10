'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { getApiErrorMessage } from '../../../shared/http/api-error';
import { reconcilePayment } from '../api/payment-reconciliation.api';
import { reconciliationKeys } from './use-reconciliation-overview';

export function useReconcilePayment() {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: (paymentId: string) => reconcilePayment(paymentId),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: reconciliationKeys.overview }),
  });

  return {
    reconcile: mutation.mutateAsync,
    pendingPaymentId: mutation.isPending ? mutation.variables : null,
    error: mutation.error
      ? getApiErrorMessage(
          mutation.error,
          'No fue posible consultar a la pasarela.',
        )
      : null,
    resetError: mutation.reset,
  };
}
