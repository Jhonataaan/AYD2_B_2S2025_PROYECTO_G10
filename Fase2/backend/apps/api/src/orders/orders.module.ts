import { Module } from '@nestjs/common';
import { OutboxModule } from '@sgo/outbox';
import { AuthModule } from '../auth/auth.module.js';
import { CartModule } from '../cart/cart.module.js';
import {
  CustomerOrdersController,
  OrdersController,
  SupportOrdersController,
} from './orders.controller.js';
import { OrdersService } from './application/orders.service.js';
import { ORDER_USE_CASES } from './application/ports/order-use-cases.port.js';

@Module({
  imports: [AuthModule, CartModule, OutboxModule],
  controllers: [
    OrdersController,
    CustomerOrdersController,
    SupportOrdersController,
  ],
  providers: [
    OrdersService,
    {
      provide: ORDER_USE_CASES,
      useExisting: OrdersService,
    },
  ],
  exports: [ORDER_USE_CASES, OrdersService],
})
export class OrdersModule {}
