'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { getApiErrorMessage } from '../../../shared/http/api-error';
import { releaseReservation } from '../api/reservations.api';

export function useReleaseReservation() {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: (id: string) => releaseReservation(id),
    onSuccess: (reservation) => {
      queryClient.invalidateQueries({ queryKey: ['reservations', reservation.id] });
      queryClient.invalidateQueries({ queryKey: ['reservations', 'list'] });
    },
  });

  return {
    release: mutation.mutateAsync,
    isReleasing: mutation.isPending,
    error: mutation.error
      ? getApiErrorMessage(mutation.error, 'No fue posible liberar la reserva.')
      : null,
  };
}
