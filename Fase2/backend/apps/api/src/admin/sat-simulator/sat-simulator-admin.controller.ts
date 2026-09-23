import { Body, Controller, Get, Post, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type {
    SatInvoiceRecord,
    SatScenarioState,
    SatSimulatorHealth,
    SetSatScenarioRequest,
} from '@sgo/contracts';
import { Roles } from '../../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../auth/guards/roles.guard.js';
import { SatSimulatorProxyService } from './sat-simulator-proxy.service.js';

@ApiTags('Admin - SAT Simulator')
@Controller('admin/sat-simulator')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
@ApiBearerAuth()
export class SatSimulatorAdminController {
    constructor(private readonly proxy: SatSimulatorProxyService) {}

    @Get('health')
    @ApiOperation({ summary: 'Salud general del contenedor del simulador SAT' })
    getHealth(): Promise<SatSimulatorHealth> {
        return this.proxy.getHealth();
    }

    @Get('scenario')
    @ApiOperation({ summary: 'Escenario técnico activo del simulador SAT' })
    getScenario(): Promise<SatScenarioState> {
        return this.proxy.getScenario();
    }

    @Put('scenario')
    @ApiOperation({ summary: 'Configura el escenario activo del simulador SAT' })
    setScenario(@Body() body: SetSatScenarioRequest): Promise<SatScenarioState> {
        return this.proxy.setScenario(body);
    }

    @Post('reset')
    @ApiOperation({ summary: 'Limpia facturas y restablece el escenario a CERTIFIED' })
    reset(): Promise<{ message: string }> {
        return this.proxy.reset();
    }

    @Get('invoices')
    @ApiOperation({ summary: 'Historial de facturas recibidas en el simulador SAT' })
    listInvoices(): Promise<SatInvoiceRecord[]> {
        return this.proxy.listInvoices();
    }
}