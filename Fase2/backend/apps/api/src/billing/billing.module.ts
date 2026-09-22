import { Module } from '@nestjs/common';
import { OutboxModule } from '@sgo/outbox';
import { AuthModule } from '../auth/auth.module.js';
import { BillingService } from './billing.service.js';
import { OrderInvoiceController } from './order-invoice.controller.js';
import { OperationsInvoiceController } from './operations-invoice.controller.js';

@Module({
    imports: [OutboxModule, AuthModule],
    controllers: [OrderInvoiceController, OperationsInvoiceController],
    providers: [BillingService],
    exports: [BillingService],
})
export class BillingModule {}