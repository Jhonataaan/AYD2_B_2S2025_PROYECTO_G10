import { Module } from '@nestjs/common';
import { INVENTORY_RESERVATION_PORT } from '@sgo/contracts';
import { ReservationsModule as ReservationsCoreModule } from '@sgo/reservations';
import { AuthModule } from '../auth/auth.module.js';
import { CartModule } from '../cart/cart.module.js';
import { ReservationsService } from './application/reservations.service.js';
import { RESERVATION_USE_CASES } from './application/ports/reservation-use-cases.port.js';
import { InventoryReservationAdapter } from './infrastructure/adapters/inventory-reservation.adapter.js';
import { ReservationsController } from './reservations.controller.js';

@Module({
  imports: [AuthModule, CartModule, ReservationsCoreModule],
  controllers: [ReservationsController],
  providers: [
    ReservationsService,
    InventoryReservationAdapter,
    {
      provide: RESERVATION_USE_CASES,
      useExisting: ReservationsService,
    },
    {
      provide: INVENTORY_RESERVATION_PORT,
      useExisting: InventoryReservationAdapter,
    },
  ],
  exports: [
    ReservationsService,
    RESERVATION_USE_CASES,
    INVENTORY_RESERVATION_PORT,
  ],
})
export class ReservationsModule {}
