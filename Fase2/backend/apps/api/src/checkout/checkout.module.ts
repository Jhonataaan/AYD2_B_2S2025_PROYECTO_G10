import { Module } from '@nestjs/common';
import { OutboxModule } from '@sgo/outbox';
import { AuthModule } from '../auth/auth.module.js';
import { CartModule } from '../cart/cart.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { CheckoutController } from './checkout.controller.js';
import { CheckoutService } from './application/checkout.service.js';
import { CHECKOUT_USE_CASES } from './application/ports/checkout-use-cases.port.js';
import { INVENTORY_RESERVATION_PORT } from '@sgo/contracts';
import { PAYMENT_PORT } from '@sgo/contracts';
import { FakeInventoryReservationAdapter } from './infrastructure/adapters/fake-inventory-reservation.adapter.js';
import { FakePaymentAdapter } from './infrastructure/adapters/fake-payment.adapter.js';

@Module({
  imports: [AuthModule, CartModule, OrdersModule, OutboxModule],
  controllers: [CheckoutController],
  providers: [
    FakeInventoryReservationAdapter,
    FakePaymentAdapter,
    {
      provide: INVENTORY_RESERVATION_PORT,
      useExisting: FakeInventoryReservationAdapter,
    },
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
    INVENTORY_RESERVATION_PORT,
    PAYMENT_PORT,
  ],
})
export class CheckoutModule {}
