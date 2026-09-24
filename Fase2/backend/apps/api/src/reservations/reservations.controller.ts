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
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { randomUUID } from 'node:crypto';
import {
  INVENTORY_FULFILLMENT_PORT,
  type AuthUserContext,
  type CreateReservationDto,
  type InventoryFulfillment,
  type InventoryFulfillmentPort,
  type OperationContext,
  type PaginatedReservationsResponse,
  type ReservationDto,
  type ReservationsQueryDto,
} from '@sgo/contracts';
import { RequireIdempotencyKey } from '@sgo/platform';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import {
  RESERVATION_USE_CASES,
  type ReservationUseCases,
} from './application/ports/reservation-use-cases.port.js';

@ApiTags('Reservations')
@Controller('reservations')
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
export class ReservationsController {
  constructor(
    @Inject(RESERVATION_USE_CASES)
    private readonly reservationsService: ReservationUseCases,
    @Inject(INVENTORY_FULFILLMENT_PORT)
    private readonly fulfillmentPort: InventoryFulfillmentPort,
  ) {}

  @Post()
  @Roles('CLIENT', 'CALL_CENTER', 'ADMIN')
  @RequireIdempotencyKey()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary:
      'Crear una reserva temporal de inventario a partir del carrito vigente (o de ítems explícitos)',
  })
  @ApiResponse({ status: 201, description: 'Reserva creada' })
  @ApiResponse({
    status: 409,
    description: 'Stock insuficiente para algún ítem (INSUFFICIENT_STOCK)',
  })
  async createReservation(
    @CurrentUser() user: AuthUserContext,
    @Body() dto: CreateReservationDto,
    @Headers('idempotency-key') idempotencyKey: string,
    @Headers('x-correlation-id') correlationIdHeader?: string,
  ): Promise<ReservationDto> {
    const context: OperationContext = {
      actorId: user.id,
      correlationId: correlationIdHeader || randomUUID(),
      idempotencyKey,
    };
    return this.reservationsService.createReservation(user, dto, context);
  }

  @Get()
  @Roles('INVENTORY', 'LOGISTICS', 'ADMIN')
  @ApiOperation({ summary: 'Listar reservas (panel operativo)' })
  @ApiResponse({ status: 200, description: 'Página de reservas' })
  async listReservations(
    @Query() query: ReservationsQueryDto,
  ): Promise<PaginatedReservationsResponse> {
    return this.reservationsService.listReservations(query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Consultar una reserva (dueño del carrito o panel operativo)',
  })
  @ApiParam({ name: 'id', description: 'UUID de la reserva' })
  @ApiResponse({ status: 200, description: 'Estado de la reserva' })
  @ApiResponse({ status: 404, description: 'Reserva no encontrada' })
  async getReservation(
    @Param('id') id: string,
    @CurrentUser() user: AuthUserContext,
  ): Promise<ReservationDto> {
    return this.reservationsService.getReservation(id, user);
  }

  @Post(':id/consume')
  @Roles('CLIENT', 'CALL_CENTER', 'ADMIN')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Marcar una reserva como consumida (idempotente)' })
  @ApiResponse({
    status: 409,
    description: 'La reserva ya expiró o no puede consumirse (RESERVATION_EXPIRED)',
  })
  async consumeReservation(
    @Param('id') id: string,
    @CurrentUser() user: AuthUserContext,
  ): Promise<ReservationDto> {
    return this.reservationsService.consumeReservation(id, user);
  }

  @Post(':id/release')
  @Roles('CLIENT', 'CALL_CENTER', 'ADMIN')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Liberar una reserva antes de su expiración (idempotente)' })
  async releaseReservation(
    @Param('id') id: string,
    @CurrentUser() user: AuthUserContext,
  ): Promise<ReservationDto> {
    return this.reservationsService.releaseReservation(id, user);
  }

  @Post(':id/fulfill')
  @Roles('INVENTORY', 'LOGISTICS', 'ADMIN')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Despachar una reserva CONSUMED: OUTBOUND real (physical y reserved bajan a la vez, idempotente)',
  })
  @ApiParam({ name: 'id', description: 'UUID de la reserva' })
  @ApiResponse({ status: 200, description: 'Movimientos OUTBOUND aplicados (o ya aplicados antes)' })
  @ApiResponse({
    status: 409,
    description: 'La reserva no está CONSUMED (RESERVATION_NOT_CONSUMED) o el saldo no la cubre',
  })
  async fulfillReservation(
    @Param('id') id: string,
    @CurrentUser() user: AuthUserContext,
    @Headers('x-correlation-id') correlationIdHeader?: string,
  ): Promise<InventoryFulfillment> {
    return this.fulfillmentPort.fulfill(id, {
      actorId: user.id,
      correlationId: correlationIdHeader || randomUUID(),
    });
  }
}
