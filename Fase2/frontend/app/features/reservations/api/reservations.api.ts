import { apiClient } from '../../../shared/http/api-client';
import type {
  PaginatedReservations,
  Reservation,
  ReservationsQueryFilters,
} from '../model/reservation.types';

export async function createReservation(
  idempotencyKey: string,
): Promise<Reservation> {
  const { data } = await apiClient.post<Reservation>(
    '/reservations',
    {},
    { headers: { 'Idempotency-Key': idempotencyKey } },
  );
  return data;
}

export async function fetchReservation(id: string): Promise<Reservation> {
  const { data } = await apiClient.get<Reservation>(
    `/reservations/${encodeURIComponent(id)}`,
  );
  return data;
}

export async function releaseReservation(id: string): Promise<Reservation> {
  const { data } = await apiClient.post<Reservation>(
    `/reservations/${encodeURIComponent(id)}/release`,
  );
  return data;
}

export async function fetchReservations(
  filters: ReservationsQueryFilters = {},
): Promise<PaginatedReservations> {
  const { data } = await apiClient.get<PaginatedReservations>('/reservations', {
    params: filters,
  });
  return data;
}
