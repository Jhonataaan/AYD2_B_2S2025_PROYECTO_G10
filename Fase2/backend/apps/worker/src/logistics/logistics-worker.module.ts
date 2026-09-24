import { Module, OnModuleInit } from '@nestjs/common';
import { OutboxHandlerRegistry } from '@sgo/outbox';
import { InventoryFulfillmentModule } from '@sgo/reservations';
import { OutboxWorkerModule } from '../outbox/outbox-worker.module.js';
import { ShipmentDispatchHandler } from './shipment-dispatch.handler.js';

@Module({
  imports: [OutboxWorkerModule, InventoryFulfillmentModule],
  providers: [ShipmentDispatchHandler],
  exports: [ShipmentDispatchHandler],
})
export class LogisticsWorkerModule implements OnModuleInit {
  constructor(
    private readonly handlers: OutboxHandlerRegistry,
    private readonly dispatchHandler: ShipmentDispatchHandler,
  ) {}

  onModuleInit(): void {
    this.handlers.register(this.dispatchHandler);
  }
}
