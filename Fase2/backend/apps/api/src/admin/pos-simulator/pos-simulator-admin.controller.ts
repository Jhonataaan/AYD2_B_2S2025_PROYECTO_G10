import { Body, Controller, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import type {
  PaginatedPosEventsResponse,
  PosScenarioState,
  PosSimulatorHealth,
  SetPosScenarioRequest,
} from '@sgo/contracts';
import { Roles } from '../../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../auth/guards/roles.guard.js';
import { PosSimulatorProxyService } from './pos-simulator-proxy.service.js';

@ApiTags('Admin - POS Simulator')
@Controller('admin/pos-simulator')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@ApiBearerAuth()
export class PosSimulatorAdminController {
  constructor(private readonly proxy: PosSimulatorProxyService) {}

  @Get('health')
  @ApiOperation({ summary: 'Salud general del contenedor del simulador POS' })
  getHealth(): Promise<PosSimulatorHealth> {
    return this.proxy.getHealth();
  }

  @Get('stores/:storeId/scenario')
  @ApiParam({ name: 'storeId', example: 'STORE-07' })
  @ApiOperation({ summary: 'Escenario técnico activo de una tienda' })
  getScenario(@Param('storeId') storeId: string): Promise<PosScenarioState> {
    return this.proxy.getScenario(storeId);
  }

  @Put('stores/:storeId/scenario')
  @ApiParam({ name: 'storeId', example: 'STORE-07' })
  @ApiOperation({
    summary: 'Aplica un escenario a una tienda (o la vuelve a SUCCESS)',
  })
  setScenario(
    @Param('storeId') storeId: string,
    @Body() body: Omit<SetPosScenarioRequest, 'storeId'>,
  ): Promise<PosScenarioState> {
    return this.proxy.setScenario({ ...body, storeId });
  }

  @Post('stores/:storeId/reset')
  @ApiParam({ name: 'storeId', example: 'STORE-07' })
  @ApiOperation({ summary: 'Limpia el escenario y el historial de una tienda' })
  resetStore(
    @Param('storeId') storeId: string,
  ): Promise<{ storeId?: string; reset: true }> {
    return this.proxy.resetStore(storeId);
  }

  @Get('stores/:storeId/events')
  @ApiParam({ name: 'storeId', example: 'STORE-07' })
  @ApiOperation({ summary: 'Historial paginado de eventos de una tienda' })
  listEvents(
    @Param('storeId') storeId: string,
    @Query('page') page = '1',
    @Query('limit') limit = '20',
  ): Promise<PaginatedPosEventsResponse> {
    return this.proxy.listEvents(
      storeId,
      Number.parseInt(page, 10) || 1,
      Number.parseInt(limit, 10) || 20,
    );
  }
}
