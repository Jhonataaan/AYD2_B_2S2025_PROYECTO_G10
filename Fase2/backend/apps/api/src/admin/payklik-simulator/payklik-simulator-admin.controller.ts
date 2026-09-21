import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../auth/guards/roles.guard.js';
import {
  PAYKLIK_PAYMENT_STATUSES,
  type PaginatedPayklikPayments,
  type PayklikPaymentRecord,
  type PayklikPaymentStatus,
  type PayklikScenarioState,
  type PayklikSimulatorHealth,
  type SetPayklikScenarioRequest,
} from './payklik-simulator.contracts.js';
import { PayklikSimulatorProxyService } from './payklik-simulator-proxy.service.js';

@ApiTags('Admin - PayKlik Simulator')
@ApiBearerAuth()
@Controller('admin/payklik-simulator')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
export class PayklikSimulatorAdminController {
  constructor(private readonly proxy: PayklikSimulatorProxyService) {}

  @Get('health')
  @ApiOperation({ summary: 'Salud del simulador PayKlik' })
  getHealth(): Promise<PayklikSimulatorHealth> {
    return this.proxy.getHealth();
  }

  @Get('scenario')
  @ApiOperation({ summary: 'Escenario activo y contador de solicitudes' })
  getScenario(): Promise<PayklikScenarioState> {
    return this.proxy.getScenario();
  }

  @Put('scenario')
  @ApiOperation({ summary: 'Actualiza el escenario de falla del simulador' })
  setScenario(
    @Body() body: SetPayklikScenarioRequest,
  ): Promise<PayklikScenarioState> {
    return this.proxy.setScenario(body);
  }

  @Post('reset')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reinicia escenario, pagos e idempotencia' })
  reset(): Promise<{ reset: true }> {
    return this.proxy.reset();
  }

  @Get('payments')
  @ApiOperation({ summary: 'Operaciones técnicas paginadas del simulador' })
  listPayments(
    @Query('page') page = '1',
    @Query('limit') limit = '20',
    @Query('status') status?: string,
  ): Promise<PaginatedPayklikPayments> {
    return this.proxy.listPayments({
      page: Number.parseInt(page, 10) || 1,
      limit: Number.parseInt(limit, 10) || 20,
      status: PAYKLIK_PAYMENT_STATUSES.includes(status as PayklikPaymentStatus)
        ? (status as PayklikPaymentStatus)
        : undefined,
    });
  }

  @Get('payments/:paymentId')
  @ApiOperation({ summary: 'Detalle técnico de una operación (sin PAN/CVV)' })
  getPayment(
    @Param('paymentId') paymentId: string,
  ): Promise<PayklikPaymentRecord> {
    return this.proxy.getPayment(paymentId);
  }
}
