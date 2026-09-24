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
import type { AuthUserContext, OperationContext } from '@sgo/contracts';
import { CreateIncidentDto, type IncidentDto } from '@sgo/contracts';
import { CurrentUser } from '../../../auth/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../../../auth/guards/jwt-auth.guard.js';
import {
  INCIDENT_USE_CASES,
  type IncidentUseCases,
} from '../../application/ports/incident-use-cases.port.js';

@ApiTags('Orders / Incidents')
@Controller('orders')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class OrderIncidentsController {
  constructor(
    @Inject(INCIDENT_USE_CASES)
    private readonly incidentsService: IncidentUseCases,
  ) {}

  @Post(':orderId/incidents')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Registrar una solicitud de cambio, devolución o incidencia sobre una orden',
  })
  @ApiParam({ name: 'orderId', description: 'ID de la orden' })
  @ApiResponse({
    status: 201,
    description: 'Incidencia registrada exitosamente',
  })
  async createIncident(
    @Param('orderId') orderId: string,
    @Body() dto: CreateIncidentDto,
    @CurrentUser() user: AuthUserContext,
    @Headers('idempotency-key') idempotencyKey?: string,
    @Headers('x-correlation-id') correlationId?: string,
  ): Promise<IncidentDto> {
    const context: OperationContext = {
      actorId: user.id,
      correlationId: correlationId || randomUUID(),
      idempotencyKey: idempotencyKey?.trim() || undefined,
    };
    return this.incidentsService.createIncident(orderId, dto, user, context);
  }

  @Get(':orderId/incidents')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Listar incidencias y reclamos asociados a una orden',
  })
  @ApiParam({ name: 'orderId', description: 'ID de la orden' })
  @ApiResponse({
    status: 200,
    description: 'Lista de incidencias de la orden',
  })
  async listIncidentsByOrder(
    @Param('orderId') orderId: string,
    @CurrentUser() user: AuthUserContext,
  ): Promise<IncidentDto[]> {
    return this.incidentsService.listIncidentsByOrder(orderId, user);
  }
}
