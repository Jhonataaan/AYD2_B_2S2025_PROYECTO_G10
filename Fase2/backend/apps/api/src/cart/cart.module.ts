import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { CartController } from './cart.controller.js';
import { CartService } from './application/cart.service.js';
import { CART_USE_CASES } from './application/ports/cart-use-cases.port.js';

@Module({
  imports: [AuthModule],
  controllers: [CartController],
  providers: [
    CartService,
    {
      provide: CART_USE_CASES,
      useExisting: CartService,
    },
  ],
  exports: [CartService, CART_USE_CASES],
})
export class CartModule {}
