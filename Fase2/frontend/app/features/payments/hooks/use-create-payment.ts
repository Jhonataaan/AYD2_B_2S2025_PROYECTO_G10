'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { getApiErrorMessage } from '../../../shared/http/api-error';
import { createPayment } from '../api/payments.api';
import type { CreatePaymentInput, PaymentDto } from '../model/payment.types';
import { paymentKeys } from './use-order-payments';

export function useCreatePayment(orderId: string) {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: ({
      input,
      idempotencyKey,
    }: {
      input: CreatePaymentInput;
      idempotencyKey: string;
    }) => createPayment(orderId, input, idempotencyKey),
    onSuccess: (payment) => {
      // Sustituye el pago si ya estaba en la lista (repetición de la misma llave).
      queryClient.setQueryData<PaymentDto[]>(paymentKeys.payments(orderId), (previous) => [
        payment,
        ...(previous ?? []).filter((item) => item.id !== payment.id),
      ]);
      void queryClient.invalidateQueries({ queryKey: paymentKeys.order(orderId) });
    },
  });

  return {
    submitPayment: mutation.mutateAsync,
    isSubmitting: mutation.isPending,
    submitError: mutation.error
      ? getApiErrorMessage(
          mutation.error,
          'No fue posible procesar el pago. Puedes intentarlo de nuevo sin riesgo de cobro doble.',
        )
      : null,
    resetSubmitError: mutation.reset,
  };
}
