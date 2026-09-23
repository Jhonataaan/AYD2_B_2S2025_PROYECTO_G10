import { Module } from '@nestjs/common';
import { OutboxModule } from '@sgo/outbox';
import {
  PaymentProviderModule,
  PaymentReconciliationModule,
} from '@sgo/payments';
import { AuthModule } from '../auth/auth.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { PAYMENTS_REPOSITORY } from './application/ports/payments-repository.port.js';
import { PAYMENT_USE_CASES } from './application/ports/payment-use-cases.port.js';
import { PaymentAuditService } from './application/payment-audit.service.js';
import { PaymentReconciliationPanelService } from './application/payment-reconciliation-panel.service.js';
import { PaymentsService } from './application/payments.service.js';
import { PaymentsRepository } from './infrastructure/persistence/payments.repository.js';
import { PaymentAuditController } from './payment-audit.controller.js';
import { PaymentReconciliationController } from './payment-reconciliation.controller.js';
import { PaymentsController } from './payments.controller.js';

@Module({
  imports: [
    AuthModule,
    OrdersModule,
    OutboxModule,
    PaymentProviderModule,
    PaymentReconciliationModule,
  ],
  controllers: [
    PaymentsController,
    PaymentReconciliationController,
    PaymentAuditController,
  ],
  providers: [
    PaymentsService,
    PaymentReconciliationPanelService,
    PaymentAuditService,
    PaymentsRepository,
    { provide: PAYMENTS_REPOSITORY, useExisting: PaymentsRepository },
    { provide: PAYMENT_USE_CASES, useExisting: PaymentsService },
  ],
  exports: [PAYMENT_USE_CASES],
})
export class PaymentsModule {}
