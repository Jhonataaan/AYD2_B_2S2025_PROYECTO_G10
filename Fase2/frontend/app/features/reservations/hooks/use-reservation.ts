'use client';

import { useQuery } from '@tanstack/react-query';
import { getApiErrorMessage } from '../../../shared/http/api-error';
import { fetchReservation } from '../api/reservations.api';

const POLL_INTERVAL_MS = 15_000;

/** Refresca desde el servidor cada 15s para detectar expiración/consumo real (worker). */
export function useReservation(id: string | null) {
  const query = useQuery({
    queryKey: ['reservations', id],
    queryFn: () => fetchReservation(id as string),
    enabled: Boolean(id),
    refetchInterval: POLL_INTERVAL_MS,
    retry: false,
  });

  return {
    reservation: query.data ?? null,
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error
      ? getApiErrorMessage(query.error, 'No fue posible consultar la reserva.')
      : null,
    refetch: query.refetch,
  };
}
