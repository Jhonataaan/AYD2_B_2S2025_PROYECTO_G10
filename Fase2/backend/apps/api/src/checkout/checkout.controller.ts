import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  UseGuards,
} from '@nestjs/common';
import { randomUUID } from 'crypto';
import type {
  AuthUserContext,
  CheckoutResultDto,
  CreateCheckoutDto,
  OperationContext,
} from '@sgo/contracts';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import {
  CHECKOUT_USE_CASES,
  type CheckoutUseCases,
} from './application/ports/checkout-use-cases.port.js';

@Controller('checkouts')
@UseGuards(JwtAuthGuard, RolesGuard)
export class CheckoutController {
  constructor(
    @Inject(CHECKOUT_USE_CASES)
    private readonly checkoutService: CheckoutUseCases,
  ) {}

  @Post()
  @Roles('CLIENT', 'CALL_CENTER', 'ADMIN')
  @HttpCode(HttpStatus.CREATED)
  async processCheckout(
    @CurrentUser() user: AuthUserContext,
    @Body() dto: CreateCheckoutDto,
    @Headers('idempotency-key') idempotencyKey?: string,
    @Headers('x-correlation-id') correlationId?: string,
  ): Promise<CheckoutResultDto> {
    const context: OperationContext = {
      actorId: user.id,
      correlationId: correlationId || randomUUID(),
      idempotencyKey: idempotencyKey || undefined,
    };

    return this.checkoutService.processCheckout(user, dto, context);
  }
}
