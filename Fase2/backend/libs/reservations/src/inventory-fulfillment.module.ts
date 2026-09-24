import { Module } from '@nestjs/common';
import { INVENTORY_FULFILLMENT_PORT } from '@sgo/contracts';
import { OutboxModule } from '@sgo/outbox';
import { PosIntegrationModule } from '@sgo/pos-integration';
import { InventoryFulfillmentAdapter } from './inventory-fulfillment.adapter.js';
import { ReservationsModule } from './reservations.module.js';

/** Salida física (OUTBOUND) de reservas consumidas; la usan la API y el worker de despacho. */
@Module({
  imports: [ReservationsModule, OutboxModule, PosIntegrationModule],
  providers: [
    InventoryFulfillmentAdapter,
    {
      provide: INVENTORY_FULFILLMENT_PORT,
      useExisting: InventoryFulfillmentAdapter,
    },
  ],
  exports: [INVENTORY_FULFILLMENT_PORT],
})
export class InventoryFulfillmentModule {}
