import { Module } from '@nestjs/common';
import { OutboxModule } from '@sgo/outbox';
import { PaymentProviderModule } from './payment-provider.module.js';
import { PaymentReconciliationService } from './payment-reconciliation.service.js';
import { PaymentReconciliationStore } from './payment-reconciliation.store.js';

/** Conciliación de cobros con resultado desconocido; la comparten la API y el worker. */
@Module({
  imports: [OutboxModule, PaymentProviderModule],
  providers: [PaymentReconciliationStore, PaymentReconciliationService],
  exports: [PaymentReconciliationStore, PaymentReconciliationService],
})
export class PaymentReconciliationModule {}
