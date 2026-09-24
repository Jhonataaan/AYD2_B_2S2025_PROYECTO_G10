import { Module, OnModuleInit } from '@nestjs/common';
import { OutboxHandlerRegistry } from '@sgo/outbox';
import { InventoryFulfillmentModule } from '@sgo/reservations';
import { OutboxWorkerModule } from '../outbox/outbox-worker.module.js';
import { InvoiceGenerationHandler } from './invoice-generation.handler.js';

@Module({
    imports: [OutboxWorkerModule, InventoryFulfillmentModule],
    providers: [InvoiceGenerationHandler],
    exports: [InvoiceGenerationHandler],
})
export class BillingWorkerModule implements OnModuleInit {
    constructor(
        private readonly handlers: OutboxHandlerRegistry,
        private readonly invoiceHandler: InvoiceGenerationHandler,
    ) {}

    onModuleInit(): void {
        this.handlers.register(this.invoiceHandler);
    }
}
