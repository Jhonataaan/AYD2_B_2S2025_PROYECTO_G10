import { Controller, Get, Inject, Param, Query, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type {
  PaginatedPosDeliveriesResponse,
  PosDeliveriesQueryDto,
  PosDeliveryDto,
} from '@sgo/contracts';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import {
  POS_DELIVERIES_USE_CASES,
  type PosDeliveriesUseCases,
} from './application/ports/pos-deliveries-use-cases.port.js';

@ApiTags('POS Deliveries')
@Controller('pos-deliveries')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('INVENTORY', 'LOGISTICS', 'ADMIN')
@ApiBearerAuth()
export class PosDeliveriesController {
  constructor(
    @Inject(POS_DELIVERIES_USE_CASES)
    private readonly posDeliveries: PosDeliveriesUseCases,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Listar entregas de eventos POS (panel operativo)' })
  @ApiResponse({ status: 200, description: 'Página de entregas POS' })
  async listDeliveries(
    @Query() query: PosDeliveriesQueryDto,
  ): Promise<PaginatedPosDeliveriesResponse> {
    return this.posDeliveries.listDeliveries(query);
  }

  @Get('stores/:storeId')
  @ApiOperation({ summary: 'Historial de entregas de una tienda específica' })
  @ApiParam({ name: 'storeId', description: 'ID de tienda, ej. STORE-07' })
  async listDeliveriesForStore(
    @Param('storeId') storeId: string,
    @Query() query: PosDeliveriesQueryDto,
  ): Promise<PaginatedPosDeliveriesResponse> {
    return this.posDeliveries.listDeliveriesForStore(storeId, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consultar una entrega POS por id' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 404, description: 'Entrega no encontrada' })
  async getDelivery(@Param('id') id: string): Promise<PosDeliveryDto> {
    return this.posDeliveries.getDelivery(id);
  }
}
