import { Module } from '@nestjs/common';
import { PaymentProviderModule } from '@sgo/payments';
import { AuthModule } from '../auth/auth.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { PAYMENTS_REPOSITORY } from './application/ports/payments-repository.port.js';
import { PAYMENT_USE_CASES } from './application/ports/payment-use-cases.port.js';
import { PaymentsService } from './application/payments.service.js';
import { PaymentsRepository } from './infrastructure/persistence/payments.repository.js';
import { PaymentsController } from './payments.controller.js';

@Module({
  imports: [AuthModule, OrdersModule, PaymentProviderModule],
  controllers: [PaymentsController],
  providers: [
    PaymentsService,
    PaymentsRepository,
    { provide: PAYMENTS_REPOSITORY, useExisting: PaymentsRepository },
    { provide: PAYMENT_USE_CASES, useExisting: PaymentsService },
  ],
  exports: [PAYMENT_USE_CASES],
})
export class PaymentsModule {}
