import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { PayklikApiKeyGuard } from './guards/payklik-api-key.guard.js';
import { PayklikService } from './payklik.service.js';

@Controller('payments')
@UseGuards(PayklikApiKeyGuard)
export class PayklikController {
  constructor(private readonly payklikService: PayklikService) {}

  @Post()
  create(
    @Body() body: unknown,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.payklikService.createPayment(body, idempotencyKey);
  }

  @Get()
  list(
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.payklikService.listPayments({ status, page, limit });
  }

  @Get('by-idempotency-key/:idempotencyKey')
  getByIdempotencyKey(@Param('idempotencyKey') idempotencyKey: string) {
    return this.payklikService.getPaymentByIdempotencyKey(idempotencyKey);
  }

  @Get(':paymentId')
  get(@Param('paymentId') paymentId: string) {
    return this.payklikService.getPayment(paymentId);
  }

  @Post(':paymentId/refunds')
  refund(
    @Param('paymentId') paymentId: string,
    @Body() body: unknown,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.payklikService.refundPayment(paymentId, body, idempotencyKey);
  }
}
