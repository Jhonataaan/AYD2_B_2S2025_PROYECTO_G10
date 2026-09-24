'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import { getApiErrorMessage } from '../../../shared/http/api-error';
import { createInventoryMovement } from '../api/inventory.api';
import type { CreateInventoryMovementInput } from '../model/inventory.types';

function newIdempotencyKey(): string {
  return `inv-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * La Idempotency-Key se genera una sola vez por intento de movimiento y se
 * reutiliza en cualquier reintento del mismo submit (para que un doble clic
 * o un reintento de red no dupliquen el movimiento). Solo rota a una nueva
 * clave después de un éxito, cuando el usuario inicia un movimiento distinto.
 */
export function useCreateInventoryMovement() {
  const queryClient = useQueryClient();
  const idempotencyKeyRef = useRef(newIdempotencyKey());

  const mutation = useMutation({
    mutationFn: (input: CreateInventoryMovementInput) =>
      createInventoryMovement(input, idempotencyKeyRef.current),
    onSuccess: (movement) => {
      idempotencyKeyRef.current = newIdempotencyKey();
      queryClient.invalidateQueries({ queryKey: ['inventory', 'balances'] });
      queryClient.invalidateQueries({
        queryKey: ['inventory', 'availability', movement.skuId],
      });
      queryClient.invalidateQueries({
        queryKey: ['inventory', 'availability', movement.skuCode],
      });
      queryClient.invalidateQueries({
        queryKey: ['inventory', 'movements', movement.skuId],
      });
      queryClient.invalidateQueries({
        queryKey: ['inventory', 'movements', movement.skuCode],
      });
    },
  });

  return {
    createMovement: mutation.mutateAsync,
    isSubmitting: mutation.isPending,
    error: mutation.error
      ? getApiErrorMessage(
          mutation.error,
          'No fue posible registrar el movimiento.',
        )
      : null,
    reset: mutation.reset,
  };
}
