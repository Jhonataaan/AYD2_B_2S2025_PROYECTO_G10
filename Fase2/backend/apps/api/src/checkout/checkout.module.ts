import { Module } from '@nestjs/common';
import { OutboxModule } from '@sgo/outbox';
import { AuthModule } from '../auth/auth.module.js';
import { CartModule } from '../cart/cart.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { ReservationsModule } from '../reservations/reservations.module.js';
import { CheckoutController } from './checkout.controller.js';
import { CheckoutService } from './application/checkout.service.js';
import { CHECKOUT_USE_CASES } from './application/ports/checkout-use-cases.port.js';
import {
  CREDIT_APPLICATION_PORT,
  CREDIT_ELIGIBILITY_PORT,
  PAYMENT_PORT,
} from '@sgo/contracts';
import { FakePaymentAdapter } from './infrastructure/adapters/fake-payment.adapter.js';
import { FakeCreditEligibilityAdapter } from './infrastructure/adapters/fake-credit-eligibility.adapter.js';
import { FakeCreditApplicationAdapter } from './infrastructure/adapters/fake-credit-application.adapter.js';

@Module({
  imports: [AuthModule, CartModule, OrdersModule, OutboxModule, ReservationsModule],
  controllers: [CheckoutController],
  providers: [
    FakePaymentAdapter,
    {
      provide: PAYMENT_PORT,
      useExisting: FakePaymentAdapter,
    },
    FakeCreditEligibilityAdapter,
    {
      provide: CREDIT_ELIGIBILITY_PORT,
      useExisting: FakeCreditEligibilityAdapter,
    },
    FakeCreditApplicationAdapter,
    {
      provide: CREDIT_APPLICATION_PORT,
      useExisting: FakeCreditApplicationAdapter,
    },
    CheckoutService,
    {
      provide: CHECKOUT_USE_CASES,
      useExisting: CheckoutService,
    },
  ],
  exports: [
    CHECKOUT_USE_CASES,
    CheckoutService,
    PAYMENT_PORT,
    CREDIT_ELIGIBILITY_PORT,
    CREDIT_APPLICATION_PORT,
  ],
})
export class CheckoutModule {}
