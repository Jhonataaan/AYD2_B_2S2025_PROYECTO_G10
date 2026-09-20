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
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type {
  AuthUserContext,
  CreateOrderDto,
  OperationContext,
  OrderDto,
  OrderQueryDto,
  OrderStatusDto,
  PaginatedOrdersResultDto,
  SupportOrderSearchQueryDto,
} from '@sgo/contracts';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import {
  ORDER_USE_CASES,
  type OrderUseCases,
} from './application/ports/order-use-cases.port.js';

@ApiTags('Orders')
@Controller('orders')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class OrdersController {
  constructor(
    @Inject(ORDER_USE_CASES) private readonly ordersService: OrderUseCases,
  ) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Crear una orden idempotente a partir del carrito activo y reserva',
  })
  @ApiHeader({
    name: 'idempotency-key',
    required: false,
    description: 'Clave única de idempotencia para prevenir cobros u órdenes duplicadas',
  })
  @ApiResponse({ status: 201, description: 'Orden creada exitosamente' })
  async createOrder(
    @CurrentUser() user: AuthUserContext,
    @Body() dto: CreateOrderDto,
    @Headers('idempotency-key') idempotencyKey?: string,
    @Headers('x-correlation-id') correlationId?: string,
  ): Promise<OrderDto> {
    const channel = user.channel === 'CALL_CENTER' ? 'CALL_CENTER' : 'WEB';
    const context: OperationContext = {
      correlationId: correlationId || `order-${Date.now()}`,
      idempotencyKey,
      actorId: user.id,
    };
    return this.ordersService.createOrder(user.id, channel, dto, context);
  }

  @Get(':id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Consultar el detalle completo de una orden con artículos y línea de tiempo',
  })
  @ApiParam({ name: 'id', description: 'ID o número de la orden' })
  @ApiResponse({ status: 200, description: 'Detalle de la orden' })
  async getOrder(
    @Param('id') orderId: string,
    @CurrentUser() user: AuthUserContext,
  ): Promise<OrderDto> {
    return this.ordersService.getOrderById(orderId, user);
  }

  @Get(':id/status')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Consulta ligera indexada del estado de una orden (< 5 segundos)',
  })
  @ApiParam({ name: 'id', description: 'ID o número de la orden' })
  @ApiResponse({ status: 200, description: 'Estado actual y resumen de línea temporal' })
  async getOrderStatus(
    @Param('id') orderId: string,
    @CurrentUser() user: AuthUserContext,
  ): Promise<OrderStatusDto> {
    return this.ordersService.getOrderStatus(orderId, user);
  }
}

@ApiTags('Orders')
@Controller('customers/me/orders')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class CustomerOrdersController {
  constructor(
    @Inject(ORDER_USE_CASES) private readonly ordersService: OrderUseCases,
  ) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Listar órdenes del cliente autenticado con filtros y paginación',
  })
  @ApiQuery({ name: 'status', required: false, description: 'Filtro por estado' })
  @ApiQuery({ name: 'page', required: false, description: 'Número de página' })
  @ApiQuery({ name: 'limit', required: false, description: 'Cantidad de órdenes por página' })
  @ApiResponse({ status: 200, description: 'Listado paginado de órdenes' })
  async getMyOrders(
    @CurrentUser() user: AuthUserContext,
    @Query() query: OrderQueryDto,
  ): Promise<PaginatedOrdersResultDto> {
    return this.ordersService.getCustomerOrders(user.id, query);
  }
}

@ApiTags('Support')
@Controller('support/orders')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('CALL_CENTER', 'ADMIN')
@ApiBearerAuth()
export class SupportOrdersController {
  constructor(
    @Inject(ORDER_USE_CASES) private readonly ordersService: OrderUseCases,
  ) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Búsqueda de órdenes para soporte por número, cliente o estado',
  })
  @ApiQuery({ name: 'query', required: false, description: 'Número de orden o cliente' })
  @ApiQuery({ name: 'status', required: false, description: 'Estado de la orden' })
  @ApiResponse({ status: 200, description: 'Resultados de búsqueda de soporte' })
  async searchOrders(
    @Query() query: SupportOrderSearchQueryDto,
    @Headers('x-correlation-id') correlationId?: string,
  ): Promise<PaginatedOrdersResultDto> {
    const context: OperationContext = {
      correlationId: correlationId || `support-search-${Date.now()}`,
    };
    return this.ordersService.searchSupportOrders(query, context);
  }

  @Get(':orderId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Consultar detalle de orden para soporte con auditoría de acceso',
  })
  @ApiParam({ name: 'orderId', description: 'ID o número de orden' })
  @ApiResponse({ status: 200, description: 'Detalle completo auditado' })
  async getSupportOrder(
    @Param('orderId') orderId: string,
    @CurrentUser() agentUser: AuthUserContext,
    @Headers('x-correlation-id') correlationId?: string,
  ): Promise<OrderDto> {
    const context: OperationContext = {
      correlationId: correlationId || `support-view-${Date.now()}`,
      actorId: agentUser.id,
    };
    return this.ordersService.getSupportOrderById(orderId, context, agentUser);
  }
}
