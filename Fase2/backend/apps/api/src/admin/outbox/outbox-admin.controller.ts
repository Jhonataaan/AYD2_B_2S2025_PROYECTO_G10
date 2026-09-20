import {
  Controller,
  BadRequestException,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthUserContext } from '@sgo/contracts';
import {
  OUTBOX_JOB_STATUSES,
  OutboxQueryService,
  OutboxReprocessService,
} from '@sgo/outbox';
import { CurrentUser } from '../../auth/decorators/current-user.decorator.js';
import { Roles } from '../../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../auth/guards/roles.guard.js';
import { OutboxJobsQueryDto } from './outbox-jobs-query.dto.js';

@ApiTags('Admin - Outbox')
@Controller('admin/outbox')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@ApiBearerAuth()
export class OutboxAdminController {
  constructor(
    private readonly outboxQuery: OutboxQueryService,
    private readonly outboxReprocess: OutboxReprocessService,
  ) {}

  @Post('jobs/:jobId/reprocess')
  @ApiOperation({
    summary: 'Reencola de forma idempotente un trabajo DEAD_LETTER',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'UUID v4 estable para reintentar esta misma solicitud.',
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiConflictResponse({
    description: 'El trabajo no está en estado DEAD_LETTER.',
  })
  @ApiParam({ name: 'jobId', format: 'uuid' })
  reprocessJob(
    @Param('jobId', new ParseUUIDPipe()) jobId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @CurrentUser() user: AuthUserContext,
  ) {
    const normalizedKey = idempotencyKey?.trim();
    if (!normalizedKey || !UUID_V4_PATTERN.test(normalizedKey)) {
      throw new BadRequestException(
        'The Idempotency-Key header must contain a UUID v4.',
      );
    }

    return this.outboxReprocess.reprocessDeadLetter(
      jobId,
      normalizedKey,
      user.id,
    );
  }

  @Get('metrics')
  @ApiOperation({
    summary: 'Contadores y antigüedad del backlog Outbox para ADMIN',
  })
  getPanelMetrics() {
    return this.outboxQuery.getPanelMetrics();
  }

  @Get('jobs')
  @ApiOperation({
    summary: 'Lista paginada de trabajos Outbox para supervisión técnica',
  })
  @ApiQuery({
    name: 'page',
    required: false,
    type: Number,
    example: 1,
    description: 'El offset máximo es 100,000; usa filtros para acotar.',
  })
  @ApiQuery({ name: 'pageSize', required: false, type: Number, example: 20 })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: OUTBOX_JOB_STATUSES,
  })
  @ApiQuery({ name: 'jobType', required: false, type: String })
  @ApiQuery({ name: 'aggregateId', required: false, type: String })
  @ApiQuery({
    name: 'createdFrom',
    required: false,
    type: String,
    description:
      'Instante ISO-8601 inclusivo (con Z u offset); filtra created_at desde este momento.',
  })
  @ApiQuery({
    name: 'createdBefore',
    required: false,
    type: String,
    description:
      'Instante ISO-8601 exclusivo (con Z u offset); filtra created_at antes de este momento.',
  })
  listJobs(@Query() query: OutboxJobsQueryDto) {
    return this.outboxQuery.findJobs({
      page: query.page,
      pageSize: query.pageSize,
      status: query.status,
      jobType: query.jobType,
      aggregateId: query.aggregateId,
      createdFrom: query.createdFrom,
      createdBefore: query.createdBefore,
    });
  }

  @Get('jobs/:jobId/attempts')
  @ApiOperation({
    summary: 'Consulta cronológica de intentos de un trabajo Outbox',
  })
  @ApiParam({ name: 'jobId', format: 'uuid' })
  findJobAttempts(@Param('jobId', new ParseUUIDPipe()) jobId: string) {
    return this.outboxQuery.findJobAttempts(jobId);
  }

  @Get('jobs/:jobId')
  @ApiOperation({
    summary: 'Consulta metadatos técnicos de un trabajo Outbox',
  })
  @ApiParam({ name: 'jobId', format: 'uuid' })
  findJobDetail(@Param('jobId', new ParseUUIDPipe()) jobId: string) {
    return this.outboxQuery.findJobDetail(jobId);
  }
}

const UUID_V4_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
