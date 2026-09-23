import {
    Controller,
    Get,
    Param,
    Header,
    UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthUserContext } from '@sgo/contracts';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { BillingService } from './billing.service.js';

@ApiTags('Invoices')
@Controller('orders')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class OrderInvoiceController {
    constructor(private readonly billingService: BillingService) {}

    @Get(':id/invoice')
    @ApiOperation({ summary: 'Obtener datos fiscales de la factura de una orden' })
    async getInvoice(
        @Param('id') orderId: string,
        @CurrentUser() user: AuthUserContext,
    ) {
        return this.billingService.getInvoiceByOrderId(orderId, user);
    }

    @Get(':id/invoice/xml')
    @Header('Content-Type', 'application/xml')
    @Header('Content-Disposition', 'attachment; filename="factura.xml"')
    @ApiOperation({ summary: 'Descarga autorizada del XML DTE certificado' })
    async getInvoiceXml(
        @Param('id') orderId: string,
        @CurrentUser() user: AuthUserContext,
    ) {
        return this.billingService.getInvoiceXml(orderId, user);
    }
}