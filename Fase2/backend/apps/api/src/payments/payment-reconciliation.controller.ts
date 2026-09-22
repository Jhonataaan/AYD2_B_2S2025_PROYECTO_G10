import {
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { randomUUID } from 'node:crypto';
import type {
  AuthUserContext,
  PaymentReconciliationOverviewDto,
  PaymentReconciliationResultDto,
} from '@sgo/contracts';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { PaymentReconciliationPanelService } from './application/payment-reconciliation-panel.service.js';

@ApiTags('Payment reconciliation')
@Controller('finance/payment-reconciliation')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('FINANCE', 'ADMIN')
@ApiBearerAuth()
export class PaymentReconciliationController {
  constructor(private readonly panel: PaymentReconciliationPanelService) {}

  @Get()
  @ApiOperation({
    summary:
      'Cobros con resultado desconocido o huérfanos, estado de su trabajo de contingencia e historial de conciliaciones',
  })
  getOverview(): Promise<PaymentReconciliationOverviewDto> {
    return this.panel.getOverview();
  }

  @Post(':paymentId/reconcile')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Consulta a PayKlik el resultado de un cobro pendiente de conciliar. Es idempotente: un cobro ya resuelto no cambia.',
  })
  @ApiParam({ name: 'paymentId', format: 'uuid' })
  reconcile(
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
    @CurrentUser() user: AuthUserContext,
    @Headers('x-correlation-id') correlationId?: string,
  ): Promise<PaymentReconciliationResultDto> {
    return this.panel.reconcileNow(paymentId, user, {
      actorId: user.id,
      correlationId: correlationId || randomUUID(),
    });
  }
}
