import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import type {
  AuthUserContext,
  LogiExpressWebhookDto,
  PaginatedShipmentsResponse,
  ShipmentDetailDto,
  ShipmentFilterQueryDto,
} from '@sgo/contracts';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { ShipmentsService } from './application/shipments.service.js';

@Controller('shipments')
export class ShipmentsController {
  constructor(private readonly shipmentsService: ShipmentsService) {}

  /**
   * Bandeja operativa para LOGISTICS y ADMIN
   */
  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('LOGISTICS', 'ADMIN')
  async listShipments(
    @Query() query: ShipmentFilterQueryDto,
  ): Promise<PaginatedShipmentsResponse> {
    return this.shipmentsService.listShipments(query);
  }

  /**
   * Detalle operativo por ID de shipment
   */
  @Get(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('LOGISTICS', 'ADMIN')
  async getShipmentById(
    @Param('id') shipmentId: string,
  ): Promise<ShipmentDetailDto> {
    return this.shipmentsService.getShipmentById(shipmentId);
  }

  /**
   * Consulta de seguimiento por ID de orden para CLIENTES y Operadores
   */
  @Get('order/:orderId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('CLIENT', 'CALL_CENTER', 'LOGISTICS', 'ADMIN')
  async getShipmentByOrderId(
    @CurrentUser() user: AuthUserContext,
    @Param('orderId') orderId: string,
  ): Promise<ShipmentDetailDto> {
    return this.shipmentsService.getShipmentByOrderId(orderId, user);
  }

  /**
   * Reintento manual de despacho/emisión de guía ante contingencias
   */
  @Post(':id/retry')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('LOGISTICS', 'ADMIN')
  @HttpCode(HttpStatus.OK)
  async retryDispatch(
    @CurrentUser() user: AuthUserContext,
    @Param('id') shipmentId: string,
    @Headers('x-correlation-id') correlationId?: string,
  ): Promise<ShipmentDetailDto> {
    return this.shipmentsService.retryDispatch(shipmentId, {
      actorId: user.id,
      correlationId: correlationId || shipmentId,
    });
  }

  /**
   * Endpoint público de Webhook para LogiExpress (protegido con firma criptográfica HMAC)
   */
  @Post('webhooks/logiexpress')
  @HttpCode(HttpStatus.OK)
  async handleLogiExpressWebhook(
    @Req() req: Request,
    @Body() payload: LogiExpressWebhookDto,
    @Headers('x-logiexpress-signature') headerSignature?: string,
    @Headers('x-signature') altSignature?: string,
  ): Promise<{ message: string; deduplicated?: boolean; processed?: boolean }> {
    const signature =
      headerSignature || altSignature || (payload as any).signature || '';
    const rawBody =
      (req as any).rawBody ?? JSON.stringify(payload);

    return this.shipmentsService.handleWebhook(payload, signature, rawBody);
  }
}
