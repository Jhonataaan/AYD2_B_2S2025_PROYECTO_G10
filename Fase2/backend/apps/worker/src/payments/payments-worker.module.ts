import { Module } from '@nestjs/common';
import { PaymentReconciliationModule } from '@sgo/payments';
import { OutboxWorkerModule } from '../outbox/outbox-worker.module.js';
import {
  PaymentReconciliationHandler,
  PaymentReconciliationHandlerRegistrar,
} from './payment-reconciliation.handler.js';
import { PaymentReconciliationSweeper } from './payment-reconciliation.sweeper.js';

@Module({
  imports: [OutboxWorkerModule, PaymentReconciliationModule],
  providers: [
    PaymentReconciliationHandler,
    PaymentReconciliationHandlerRegistrar,
    PaymentReconciliationSweeper,
  ],
})
export class PaymentsWorkerModule {}
