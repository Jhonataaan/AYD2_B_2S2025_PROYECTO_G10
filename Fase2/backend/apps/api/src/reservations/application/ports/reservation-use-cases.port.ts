import type {
  AuthUserContext,
  CreateReservationDto,
  OperationContext,
  PaginatedReservationsResponse,
  ReservationDto,
  ReservationsQueryDto,
} from '@sgo/contracts';

export interface ReservationUseCases {
  createReservation(
    user: AuthUserContext,
    dto: CreateReservationDto,
    context: OperationContext,
  ): Promise<ReservationDto>;
  getReservation(id: string, user: AuthUserContext): Promise<ReservationDto>;
  consumeReservation(
    id: string,
    user: AuthUserContext,
  ): Promise<ReservationDto>;
  releaseReservation(
    id: string,
    user: AuthUserContext,
  ): Promise<ReservationDto>;
  listReservations(
    query: ReservationsQueryDto,
  ): Promise<PaginatedReservationsResponse>;
}

export const RESERVATION_USE_CASES = Symbol('RESERVATION_USE_CASES');
