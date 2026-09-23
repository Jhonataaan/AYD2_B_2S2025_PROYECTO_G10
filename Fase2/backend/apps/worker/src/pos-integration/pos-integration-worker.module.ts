import { Module, type OnModuleInit } from '@nestjs/common';
import { OutboxHandlerRegistry } from '@sgo/outbox';
import { PosIntegrationModule } from '@sgo/pos-integration';
import { OutboxWorkerModule } from '../outbox/outbox-worker.module.js';
import { PosDeliveryHandler } from './pos-delivery.handler.js';

@Module({
  imports: [OutboxWorkerModule, PosIntegrationModule],
  providers: [PosDeliveryHandler],
  exports: [PosDeliveryHandler],
})
export class PosIntegrationWorkerModule implements OnModuleInit {
  constructor(
    private readonly handlers: OutboxHandlerRegistry,
    private readonly deliveryHandler: PosDeliveryHandler,
  ) {}

  onModuleInit(): void {
    this.handlers.register(this.deliveryHandler);
  }
}
