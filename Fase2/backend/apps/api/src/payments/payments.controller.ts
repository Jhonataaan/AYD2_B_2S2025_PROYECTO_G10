import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { randomUUID } from 'node:crypto';
import {
  CreatePaymentRequestDto,
  RefundPaymentRequestDto,
  type AuthUserContext,
  type OperationContext,
  type PaymentDto,
} from '@sgo/contracts';
import { RequireIdempotencyKey } from '@sgo/platform';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import {
  PAYMENT_USE_CASES,
  type PaymentUseCases,
} from './application/ports/payment-use-cases.port.js';

const IDEMPOTENCY_HEADER = {
  name: 'idempotency-key',
  required: true,
  description:
    'Llave estable de la operación (8 a 128 caracteres). Repetirla devuelve el mismo resultado sin cobrar de nuevo.',
};

@ApiTags('Payments')
@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
export class PaymentsController {
  constructor(
    @Inject(PAYMENT_USE_CASES) private readonly payments: PaymentUseCases,
  ) {}

  @Post('orders/:orderId/payments')
  @Roles('CLIENT')
  @RequireIdempotencyKey()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Paga una orden propia. El monto lo calcula el servidor; nunca se acepta desde la solicitud.',
  })
  @ApiHeader(IDEMPOTENCY_HEADER)
  @ApiParam({ name: 'orderId', format: 'uuid' })
  @ApiResponse({
    status: 201,
    description:
      'Resultado del cobro: APPROVED, REJECTED, UNKNOWN (en verificación) o PENDING (conciliación).',
  })
  createPayment(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() dto: CreatePaymentRequestDto,
    @CurrentUser() user: AuthUserContext,
    @Headers('idempotency-key') idempotencyKey: string,
    @Headers('x-correlation-id') correlationId?: string,
  ): Promise<PaymentDto> {
    return this.payments.createPayment(
      orderId,
      dto,
      user,
      this.context(user, idempotencyKey, correlationId),
    );
  }

  @Get('orders/:orderId/payments')
  @Roles('CLIENT', 'CALL_CENTER', 'FINANCE', 'ADMIN')
  @ApiOperation({
    summary: 'Pagos de una orden, del más reciente al más antiguo',
  })
  @ApiParam({ name: 'orderId', format: 'uuid' })
  listOrderPayments(
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @CurrentUser() user: AuthUserContext,
    @Headers('x-correlation-id') correlationId?: string,
  ): Promise<PaymentDto[]> {
    return this.payments.listOrderPayments(
      orderId,
      user,
      this.context(user, undefined, correlationId),
    );
  }

  @Get('payments/:paymentId')
  @Roles('CLIENT', 'CALL_CENTER', 'FINANCE', 'ADMIN')
  @ApiOperation({
    summary:
      'Consulta un pago. Los intentos técnicos solo se incluyen para FINANCE y ADMIN.',
  })
  @ApiParam({ name: 'paymentId', format: 'uuid' })
  getPayment(
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
    @CurrentUser() user: AuthUserContext,
  ): Promise<PaymentDto> {
    return this.payments.getPayment(paymentId, user);
  }

  @Post('payments/:paymentId/refunds')
  @Roles('FINANCE', 'ADMIN')
  @RequireIdempotencyKey()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Reembolsa total o parcialmente un pago aprobado (FINANCE y ADMIN)',
  })
  @ApiHeader(IDEMPOTENCY_HEADER)
  @ApiParam({ name: 'paymentId', format: 'uuid' })
  refundPayment(
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
    @Body() dto: RefundPaymentRequestDto,
    @CurrentUser() user: AuthUserContext,
    @Headers('idempotency-key') idempotencyKey: string,
    @Headers('x-correlation-id') correlationId?: string,
  ): Promise<PaymentDto> {
    return this.payments.refundPayment(
      paymentId,
      dto,
      user,
      this.context(user, idempotencyKey, correlationId),
    );
  }

  private context(
    user: AuthUserContext,
    idempotencyKey: string | undefined,
    correlationId: string | undefined,
  ): OperationContext {
    return {
      actorId: user.id,
      correlationId: correlationId || randomUUID(),
      idempotencyKey: idempotencyKey?.trim() || undefined,
    };
  }
}
