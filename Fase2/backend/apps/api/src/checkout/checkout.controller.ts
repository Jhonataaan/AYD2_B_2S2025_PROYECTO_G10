import {
  Body,
  Controller,
  Get,
  Headers,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { randomUUID } from 'crypto';
import type {
  AuthUserContext,
  CheckoutResultDto,
  CreateCheckoutDto,
  CreditApplicationResultV1,
  CreditEligibilityResultV1,
  OperationContext,
  OrderDto,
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
  async processCheckout(
    @CurrentUser() user: AuthUserContext,
    @Body() dto: CreateCheckoutDto,
    @Headers('idempotency-key') idempotencyKey?: string,
    @Headers('x-correlation-id') correlationId?: string,
    @Res({ passthrough: true }) res?: Response,
  ): Promise<CheckoutResultDto> {
    const context: OperationContext = {
      actorId: user.id,
      correlationId: correlationId || randomUUID(),
      idempotencyKey: idempotencyKey || undefined,
    };

    const result = await this.checkoutService.processCheckout(user, dto, context);

    if (result.paymentMode === 'CREDIT_30_DAYS') {
      res?.status(HttpStatus.ACCEPTED); // 202 Accepted per ADR-025
    } else {
      res?.status(HttpStatus.CREATED); // 201 Created para PayKlik
    }

    return result;
  }

  @Get('credit-eligibility')
  @Roles('CLIENT', 'CALL_CENTER', 'ADMIN')
  async checkCreditEligibility(
    @CurrentUser() user: AuthUserContext,
    @Query('channel') channel?: string,
  ): Promise<CreditEligibilityResultV1> {
    return this.checkoutService.checkCreditEligibility(user, channel);
  }

  @Get('orders/:orderId/credit-application')
  @Roles('CLIENT', 'CALL_CENTER', 'ADMIN')
  async getCreditApplication(
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
    @CurrentUser() user: AuthUserContext,
  ): Promise<CreditApplicationResultV1 | null> {
    return this.checkoutService.getCreditApplication(orderId, user);
  }

  @Post('orders/:orderId/switch-to-payklik')
  @Roles('CLIENT', 'CALL_CENTER', 'ADMIN')
  async switchToPayklik(
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
    @CurrentUser() user: AuthUserContext,
    @Headers('x-correlation-id') correlationId?: string,
  ): Promise<OrderDto> {
    const context: OperationContext = {
      actorId: user.id,
      correlationId: correlationId || randomUUID(),
    };

    return this.checkoutService.switchToPayklik(orderId, user, context);
  }
}
