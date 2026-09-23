'use client';

import { useMutation } from '@tanstack/react-query';
import { useRef } from 'react';
import { getApiErrorMessage } from '../../../shared/http/api-error';
import { createReservation } from '../api/reservations.api';

function newIdempotencyKey(): string {
  return `res-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * La Idempotency-Key se genera una sola vez por intento de reserva y solo
 * rota tras un resultado (éxito o error de negocio), para que un doble clic
 * o un reintento de red reciban la MISMA reserva en vez de crear dos.
 */
export function useCreateReservation() {
  const idempotencyKeyRef = useRef(newIdempotencyKey());

  const mutation = useMutation({
    mutationFn: () => createReservation(idempotencyKeyRef.current),
  });

  return {
    createReservation: mutation.mutateAsync,
    reservation: mutation.data ?? null,
    isCreating: mutation.isPending,
    error: mutation.error
      ? getApiErrorMessage(mutation.error, 'No fue posible crear la reserva.')
      : null,
    reset: () => {
      idempotencyKeyRef.current = newIdempotencyKey();
      mutation.reset();
    },
  };
}
