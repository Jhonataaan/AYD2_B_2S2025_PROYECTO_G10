import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import {
  PaymentAuditService,
  type PaymentAuditPage,
} from './application/payment-audit.service.js';
import { PaymentAuditQueryDto } from './payment-audit-query.dto.js';

@ApiTags('Payment audit')
@Controller('finance/audit/payments')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('FINANCE', 'ADMIN')
@ApiBearerAuth()
export class PaymentAuditController {
  constructor(private readonly audit: PaymentAuditService) {}

  @Get()
  @ApiOperation({
    summary:
      'Bitácora de cada intento de cobro y reembolso (orden, canal, fecha, resultado), sin datos de tarjeta',
  })
  list(@Query() query: PaymentAuditQueryDto): Promise<PaymentAuditPage> {
    const { page, pageSize, ...filters } = query;
    return this.audit.query({ page, pageSize, ...filters });
  }
}
