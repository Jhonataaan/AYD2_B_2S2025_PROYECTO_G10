import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Query,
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
import type {
  AuthUserContext,
  InventoryMovementDto,
  PaginatedInventoryBalancesResponse,
  PaginatedInventoryMovementsResponse,
  SkuAvailabilityDto,
} from '@sgo/contracts';
import {
  CreateInventoryMovementDto,
  InventoryMovementsQueryDto,
  InventoryQueryDto,
} from '@sgo/contracts';
import { RequireIdempotencyKey } from '@sgo/platform';
import * as crypto from 'node:crypto';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import {
  INVENTORY_USE_CASES,
  type InventoryUseCases,
} from './application/ports/inventory-use-cases.port.js';

@ApiTags('Inventory')
@Controller('inventory')
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
export class InventoryController {
  constructor(
    @Inject(INVENTORY_USE_CASES)
    private readonly inventoryService: InventoryUseCases,
  ) {}

  @Get()
  @Roles('INVENTORY', 'LOGISTICS', 'ADMIN')
  @ApiOperation({
    summary:
      'Listar balances de inventario por SKU/ubicación (panel interno)',
  })
  @ApiResponse({ status: 200, description: 'Página de balances de inventario' })
  async listBalances(
    @Query() query: InventoryQueryDto,
  ): Promise<PaginatedInventoryBalancesResponse> {
    return this.inventoryService.listBalances(query);
  }

  @Get(':sku')
  @ApiOperation({
    summary:
      'Disponibilidad de un SKU en las 34 ubicaciones (clientes y panel interno)',
  })
  @ApiParam({ name: 'sku', description: 'UUID o código del SKU' })
  @ApiResponse({ status: 200, description: 'Disponibilidad por ubicación' })
  @ApiResponse({ status: 404, description: 'SKU no encontrado' })
  async getSkuAvailability(
    @Param('sku') sku: string,
  ): Promise<SkuAvailabilityDto> {
    return this.inventoryService.getSkuAvailability(sku);
  }

  @Get(':sku/movements')
  @Roles('INVENTORY', 'LOGISTICS', 'ADMIN')
  @ApiOperation({ summary: 'Historial de movimientos de un SKU (panel interno)' })
  @ApiParam({ name: 'sku', description: 'UUID o código del SKU' })
  @ApiResponse({ status: 200, description: 'Página de movimientos' })
  async listMovements(
    @Param('sku') sku: string,
    @Query() query: InventoryMovementsQueryDto,
  ): Promise<PaginatedInventoryMovementsResponse> {
    return this.inventoryService.listMovementsForSku(sku, query);
  }

  @Post('movements')
  @Roles('INVENTORY', 'LOGISTICS', 'ADMIN')
  @RequireIdempotencyKey()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Registrar un movimiento de entrada, salida o ajuste',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: '8 a 128 caracteres imprimibles; reenviar la misma clave devuelve el mismo movimiento',
  })
  @ApiResponse({ status: 201, description: 'Movimiento registrado' })
  @ApiResponse({
    status: 409,
    description: 'Stock físico insuficiente (INSUFFICIENT_PHYSICAL_STOCK)',
  })
  async createMovement(
    @Body() dto: CreateInventoryMovementDto,
    @CurrentUser() user: AuthUserContext,
    @Headers('idempotency-key') idempotencyKey: string,
    @Headers('x-correlation-id') correlationIdHeader?: string,
  ): Promise<InventoryMovementDto> {
    const correlationId = correlationIdHeader || crypto.randomUUID();
    return this.inventoryService.createMovement(dto, user.id, {
      correlationId,
      idempotencyKey,
    });
  }
}
