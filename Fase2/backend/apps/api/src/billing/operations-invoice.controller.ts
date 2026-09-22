import {
    Controller,
    Get,
    Post,
    Param,
    Query,
    UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthUserContext } from '@sgo/contracts';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { BillingService } from './billing.service.js';

@ApiTags('Operations - Billing')
@Controller('operations/invoices')
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
export class OperationsInvoiceController {
    constructor(private readonly billingService: BillingService) {}

    @Get()
    @Roles('ADMIN', 'FINANCE')
    @ApiOperation({ summary: 'Bandeja de facturas para finanzas y administración' })
    async listInvoices(
        @Query('orderNumber') orderNumber?: string,
        @Query('status') status?: string,
        @Query('startDate') startDate?: string,
        @Query('endDate') endDate?: string,
        @Query('page') page?: number,
        @Query('limit') limit?: number,
    ) {
        return this.billingService.listInvoices({
        orderNumber,
        status,
        startDate,
        endDate,
        page,
        limit,
        });
    }

    @Get(':invoiceId')
    @Roles('ADMIN', 'FINANCE')
    @ApiOperation({ summary: 'Detalle de auditoría, intentos y respuesta SAT de una factura' })
    async getInvoiceDetail(@Param('invoiceId') invoiceId: string) {
        return this.billingService.getInvoiceDetail(invoiceId);
    }

    @Post(':invoiceId/retry')
    @Roles('ADMIN')
    @ApiOperation({ summary: 'Reintentar certificación fiscal de una factura fallida' })
    async retryInvoice(
        @Param('invoiceId') invoiceId: string,
        @CurrentUser() user: AuthUserContext,
    ) {
        return this.billingService.retryInvoice(invoiceId, user.id);
    }
}