import { Module } from '@nestjs/common';
import { ReservationsStore } from './reservations.store.js';

/** Locking de reservas temporales de inventario; la comparten la API y el worker. */
@Module({
  providers: [ReservationsStore],
  exports: [ReservationsStore],
})
export class ReservationsModule {}
