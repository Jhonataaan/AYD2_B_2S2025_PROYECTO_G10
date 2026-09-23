import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { OperationsErpService } from './operations-erp.service.js';

@ApiTags('Operations - ERP Export')
@Controller('operations/erp')
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
export class OperationsErpController {
  constructor(private readonly erpService: OperationsErpService) {}

  @Get('batches')
  @Roles('ADMIN', 'FINANCE')
  @ApiOperation({ summary: 'Listado paginado de lotes de exportación contable hacia ERP' })
  async listBatches(
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.erpService.listBatches(page, limit);
  }

  @Get('batches/:batchId')
  @Roles('ADMIN', 'FINANCE')
  @ApiOperation({ summary: 'Detalle de un lote ERP, ventas incluidas, ACK y trazabilidad' })
  async getBatchDetail(@Param('batchId') batchId: string) {
    return this.erpService.getBatchDetail(batchId);
  }

  @Get('batches/:batchId/download')
  @Roles('ADMIN', 'FINANCE')
  @ApiOperation({ summary: 'Descargar el archivo CSV o XML idéntico enviado al receptor' })
  async downloadBatch(
    @Param('batchId') batchId: string,
    @Res() res: Response,
  ) {
    const file = await this.erpService.getBatchDownload(batchId);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    return res.send(file.content);
  }

  @Post('batches/:batchId/retry')
  @HttpCode(HttpStatus.OK)
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Reintentar exportación de un lote fallido/rechazado (solo ADMIN)' })
  async retryBatch(@Param('batchId') batchId: string) {
    return this.erpService.retryBatch(batchId);
  }

  @Get('schedule')
  @Roles('ADMIN', 'FINANCE')
  @ApiOperation({ summary: 'Consulta de periodicidad y estado del cron de exportación' })
  async getSchedule() {
    return this.erpService.getSchedule();
  }
}