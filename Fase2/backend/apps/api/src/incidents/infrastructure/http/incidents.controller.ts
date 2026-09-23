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
import type {
  AuthUserContext,
  IncidentDto,
  OperationContext,
  PaginatedIncidentsResultDto,
} from '@sgo/contracts';
import {
  ApproveIncidentDto,
  IncidentQueryDto,
  ProcessIncidentDto,
  RejectIncidentDto,
} from '@sgo/contracts';
import { CurrentUser } from '../../../auth/decorators/current-user.decorator.js';
import { Roles } from '../../../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../../../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../../auth/guards/roles.guard.js';
import {
  INCIDENT_USE_CASES,
  type IncidentUseCases,
} from '../../application/ports/incident-use-cases.port.js';

@ApiTags('Incidents')
@Controller('incidents')
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
export class IncidentsController {
  constructor(
    @Inject(INCIDENT_USE_CASES)
    private readonly incidentsService: IncidentUseCases,
  ) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Bandeja paginada de incidencias, cambios y devoluciones con filtros',
  })
  @ApiResponse({
    status: 200,
    description: 'Lista paginada de incidencias',
  })
  async listIncidents(
    @Query() query: IncidentQueryDto,
    @CurrentUser() user: AuthUserContext,
  ): Promise<PaginatedIncidentsResultDto> {
    return this.incidentsService.listIncidents(query, user);
  }

  @Get(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Consultar detalle de una incidencia por ID o número de incidencia',
  })
  @ApiParam({ name: 'id', description: 'ID o número de la incidencia' })
  @ApiResponse({
    status: 200,
    description: 'Detalle de la incidencia encontrada',
  })
  async getIncident(
    @Param('id') id: string,
    @CurrentUser() user: AuthUserContext,
  ): Promise<IncidentDto> {
    return this.incidentsService.getIncidentById(id, user);
  }

  @Post(':id/approve')
  @Roles('CALL_CENTER', 'ADMIN')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Aprobar solicitud de incidencia o devolución',
  })
  @ApiParam({ name: 'id', description: 'ID de la incidencia' })
  @ApiResponse({
    status: 200,
    description: 'Incidencia aprobada',
  })
  async approveIncident(
    @Param('id') id: string,
    @Body() dto: ApproveIncidentDto,
    @CurrentUser() user: AuthUserContext,
    @Headers('idempotency-key') idempotencyKey?: string,
    @Headers('x-correlation-id') correlationId?: string,
  ): Promise<IncidentDto> {
    const context: OperationContext = {
      actorId: user.id,
      correlationId: correlationId || randomUUID(),
      idempotencyKey: idempotencyKey?.trim() || undefined,
    };
    return this.incidentsService.approveIncident(id, dto, user, context);
  }

  @Post(':id/reject')
  @Roles('CALL_CENTER', 'ADMIN')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Rechazar solicitud de incidencia o devolución con motivo',
  })
  @ApiParam({ name: 'id', description: 'ID de la incidencia' })
  @ApiResponse({
    status: 200,
    description: 'Incidencia rechazada',
  })
  async rejectIncident(
    @Param('id') id: string,
    @Body() dto: RejectIncidentDto,
    @CurrentUser() user: AuthUserContext,
    @Headers('idempotency-key') idempotencyKey?: string,
    @Headers('x-correlation-id') correlationId?: string,
  ): Promise<IncidentDto> {
    const context: OperationContext = {
      actorId: user.id,
      correlationId: correlationId || randomUUID(),
      idempotencyKey: idempotencyKey?.trim() || undefined,
    };
    return this.incidentsService.rejectIncident(id, dto, user, context);
  }

  @Post(':id/process')
  @Roles('CALL_CENTER', 'ADMIN')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Procesar compensaciones automáticas (reembolso en PayKlik y movimiento de inventario)',
  })
  @ApiParam({ name: 'id', description: 'ID de la incidencia' })
  @ApiResponse({
    status: 200,
    description: 'Incidencia procesada con compensaciones ejecutadas',
  })
  async processIncident(
    @Param('id') id: string,
    @Body() dto: ProcessIncidentDto,
    @CurrentUser() user: AuthUserContext,
    @Headers('idempotency-key') idempotencyKey?: string,
    @Headers('x-correlation-id') correlationId?: string,
  ): Promise<IncidentDto> {
    const context: OperationContext = {
      actorId: user.id,
      correlationId: correlationId || randomUUID(),
      idempotencyKey: idempotencyKey?.trim() || undefined,
    };
    return this.incidentsService.processIncident(id, dto, user, context);
  }
}
