'use client';

import { useQuery } from '@tanstack/react-query';
import { getApiErrorMessage } from '../../../shared/http/api-error';
import { fetchReservations } from '../api/reservations.api';
import type { ReservationsQueryFilters } from '../model/reservation.types';

export function useReservationsList(filters: ReservationsQueryFilters) {
  const query = useQuery({
    queryKey: ['reservations', 'list', filters],
    queryFn: () => fetchReservations(filters),
  });

  return {
    reservations: query.data?.data ?? [],
    meta: query.data?.meta ?? {
      page: filters.page || 1,
      limit: filters.limit || 20,
      total: 0,
      totalPages: 1,
    },
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    isError: query.isError,
    error: query.error
      ? getApiErrorMessage(query.error, 'No fue posible cargar las reservas.')
      : null,
    refetch: query.refetch,
  };
}
