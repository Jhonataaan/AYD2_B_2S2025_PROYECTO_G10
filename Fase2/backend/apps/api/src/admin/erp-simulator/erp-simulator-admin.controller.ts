import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type {
  ErpImportRecord,
  ErpScenarioState,
  ErpSimulatorHealth,
  SetErpScenarioRequest,
} from '@sgo/contracts';
import { Roles } from '../../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../auth/guards/roles.guard.js';
import { ErpSimulatorProxyService } from './erp-simulator-proxy.service.js';

@ApiTags('Admin - ERP Simulator')
@Controller('admin/erp-simulator')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@ApiBearerAuth()
export class ErpSimulatorAdminController {
  constructor(private readonly proxy: ErpSimulatorProxyService) {}

  @Get('health')
  @ApiOperation({ summary: 'Salud general del contenedor simulador ERP-Core' })
  getHealth(): Promise<ErpSimulatorHealth> {
    return this.proxy.getHealth();
  }

  @Get('scenario')
  @ApiOperation({ summary: 'Escenario técnico activo del simulador ERP' })
  getScenario(): Promise<ErpScenarioState> {
    return this.proxy.getScenario();
  }

  @Put('scenario')
  @ApiOperation({ summary: 'Configura el escenario activo del simulador ERP' })
  setScenario(@Body() body: SetErpScenarioRequest): Promise<ErpScenarioState> {
    return this.proxy.setScenario(body);
  }

  @Post('reset')
  @ApiOperation({ summary: 'Limpia importaciones y restablece el escenario a ACCEPTED' })
  reset(): Promise<{ message: string }> {
    return this.proxy.reset();
  }

  @Get('imports')
  @ApiOperation({ summary: 'Historial de importaciones recibidas en ERP-Core' })
  listImports(): Promise<ErpImportRecord[]> {
    return this.proxy.listImports();
  }

  @Get('imports/:id')
  @ApiOperation({ summary: 'Detalle de una importación específica' })
  getImport(@Param('id') id: string): Promise<ErpImportRecord> {
    return this.proxy.getImport(id);
  }

  @Get('imports/:id/raw')
  @ApiOperation({ summary: 'Descarga del archivo original recibido en ERP-Core' })
  async downloadRawFile(@Param('id') id: string, @Res() res: Response): Promise<void> {
    const file = await this.proxy.getRawFile(id);
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
    res.send(file.content);
  }
}
