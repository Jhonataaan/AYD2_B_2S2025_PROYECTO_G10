import { Module } from '@nestjs/common';
import { ReservationsModule } from '@sgo/reservations';
import { ReservationExpirationSweeper } from './reservation-expiration.sweeper.js';

@Module({
  imports: [ReservationsModule],
  providers: [ReservationExpirationSweeper],
})
export class ReservationsWorkerModule {}
