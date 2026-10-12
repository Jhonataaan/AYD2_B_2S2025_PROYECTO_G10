import { Module } from '@nestjs/common';
import { OutboxModule } from '@sgo/outbox';
import { AuthModule } from '../auth/auth.module.js';
import { CartModule } from '../cart/cart.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { ReservationsModule } from '../reservations/reservations.module.js';
import { CheckoutController } from './checkout.controller.js';
import { CheckoutService } from './application/checkout.service.js';
import { CHECKOUT_USE_CASES } from './application/ports/checkout-use-cases.port.js';
import { PAYMENT_PORT } from '@sgo/contracts';
import { CreditModule } from '@sgo/credit';
import { FakePaymentAdapter } from './infrastructure/adapters/fake-payment.adapter.js';

@Module({
  imports: [
    AuthModule,
    CartModule,
    OrdersModule,
    OutboxModule,
    ReservationsModule,
    // Elegibilidad y solicitudes de crédito reales (antes eran fakes en memoria).
    CreditModule,
  ],
  controllers: [CheckoutController],
  providers: [
    FakePaymentAdapter,
    {
      provide: PAYMENT_PORT,
      useExisting: FakePaymentAdapter,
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
    CreditModule,
  ],
})
export class CheckoutModule {}
