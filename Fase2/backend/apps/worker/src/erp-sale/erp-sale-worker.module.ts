import { Module, type OnModuleInit } from '@nestjs/common';
import { OutboxHandlerRegistry } from '@sgo/outbox';
import { OutboxWorkerModule } from '../outbox/outbox-worker.module.js';
import { ErpSaleHttpAdapter } from './erp-sale-http.adapter.js';
import { ErpSaleRegistrationHandler } from './erp-sale-registration.handler.js';

@Module({
  imports: [OutboxWorkerModule],
  providers: [ErpSaleHttpAdapter, ErpSaleRegistrationHandler],
})
export class ErpSaleWorkerModule implements OnModuleInit {
  constructor(
    private readonly registry: OutboxHandlerRegistry,
    private readonly handler: ErpSaleRegistrationHandler,
  ) {}

  onModuleInit(): void {
    this.registry.register(this.handler);
  }
}
