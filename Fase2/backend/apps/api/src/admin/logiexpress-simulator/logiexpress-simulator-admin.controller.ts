import {
  Body,
  Controller,
  Get,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type {
  LogiExpressScenarioState,
  LogiExpressShipmentStatus,
  LogiExpressSimulatorHealth,
  LogiExpressWebhookEventDto,
  PaginatedLogiExpressShipmentsResponse,
  PaginatedLogiExpressWebhooksResponse,
  SetLogiExpressScenarioRequest,
} from '@sgo/contracts';
import { Roles } from '../../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../auth/guards/roles.guard.js';
import { LogiexpressSimulatorProxyService } from './logiexpress-simulator-proxy.service.js';

@ApiTags('Admin - LogiExpress Simulator')
@Controller('admin/logiexpress-simulator')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@ApiBearerAuth()
export class LogiexpressSimulatorAdminController {
  constructor(
    private readonly proxy: LogiexpressSimulatorProxyService,
  ) {}

  @Get('health')
  @ApiOperation({ summary: 'Salud general del simulador LogiExpress' })
  getHealth(): Promise<LogiExpressSimulatorHealth> {
    return this.proxy.getHealth();
  }

  @Get('scenario')
  @ApiOperation({ summary: 'Escenario activo de LogiExpress' })
  getScenario(): Promise<LogiExpressScenarioState> {
    return this.proxy.getScenario();
  }

  @Put('scenario')
  @ApiOperation({ summary: 'Actualiza el escenario de prueba de LogiExpress' })
  setScenario(
    @Body() body: SetLogiExpressScenarioRequest,
  ): Promise<LogiExpressScenarioState> {
    return this.proxy.setScenario(body);
  }

  @Post('reset')
  @ApiOperation({
    summary: 'Reinicia el estado del simulador LogiExpress (guías y webhooks)',
  })
  reset(): Promise<{ reset: true }> {
    return this.proxy.reset();
  }

  @Get('shipments')
  @ApiOperation({ summary: 'Lista paginada de envíos generados en LogiExpress' })
  listShipments(
    @Query('page') page = '1',
    @Query('limit') limit = '20',
  ): Promise<PaginatedLogiExpressShipmentsResponse> {
    return this.proxy.listShipments(
      Number.parseInt(page, 10) || 1,
      Number.parseInt(limit, 10) || 20,
    );
  }

  @Get('webhooks')
  @ApiOperation({ summary: 'Historial paginado de webhooks emitidos por LogiExpress' })
  listWebhooks(
    @Query('page') page = '1',
    @Query('limit') limit = '20',
  ): Promise<PaginatedLogiExpressWebhooksResponse> {
    return this.proxy.listWebhooks(
      Number.parseInt(page, 10) || 1,
      Number.parseInt(limit, 10) || 20,
    );
  }

  @Post('webhooks/emit')
  @ApiOperation({ summary: 'Dispara un webhook de demostración firmado' })
  emitWebhook(
    @Body()
    body: {
      trackingId?: string;
      status?: LogiExpressShipmentStatus;
      reason?: string;
    },
  ): Promise<LogiExpressWebhookEventDto> {
    return this.proxy.emitWebhook(body);
  }

  @Post('shipments/demo')
  @ApiOperation({ summary: 'Genera una guía de demostración para pruebas' })
  createDemoShipment(): Promise<any> {
    return this.proxy.createDemoShipment();
  }
}
