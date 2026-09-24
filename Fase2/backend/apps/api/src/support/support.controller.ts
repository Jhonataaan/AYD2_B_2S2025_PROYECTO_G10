import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Inject,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type {
  AddItemToCartDto,
  AuthUserContext,
  CartDto,
  CloseSupportSessionDto,
  CustomerDetailDto,
  PaginatedCustomersResultDto,
  StartSupportSessionDto,
  SupportAuditLogDto,
  SupportSessionDto,
  UpdateCartItemDto,
} from '@sgo/contracts';
import { CustomerSearchQueryDto } from '@sgo/contracts';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import {
  SUPPORT_USE_CASES,
  type SupportUseCases,
} from './application/ports/support-use-cases.port.js';
import {
  CART_USE_CASES,
  type CartUseCases,
} from '../cart/application/ports/cart-use-cases.port.js';

@ApiTags('Support')
@Controller('support')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('CALL_CENTER', 'ADMIN')
@ApiBearerAuth()
export class SupportController {
  constructor(
    @Inject(SUPPORT_USE_CASES)
    private readonly supportService: SupportUseCases,
    @Inject(CART_USE_CASES) private readonly cartUseCases: CartUseCases,
  ) {}

  @Get('customers')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Búsqueda paginada de clientes para atención telefónica',
  })
  @ApiResponse({
    status: 200,
    description: 'Lista paginada de clientes encontrados',
  })
  async searchCustomers(
    @Query() query: CustomerSearchQueryDto,
  ): Promise<PaginatedCustomersResultDto> {
    return this.supportService.searchCustomers(query);
  }

  @Get('customers/:customerId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Consultar ficha detallada y resumen del carrito de un cliente',
  })
  @ApiParam({ name: 'customerId', description: 'ID del cliente' })
  @ApiResponse({
    status: 200,
    description: 'Ficha del cliente, carrito activo y sesiones recientes',
  })
  async getCustomerDetail(
    @Param('customerId') customerId: string,
  ): Promise<CustomerDetailDto> {
    return this.supportService.getCustomerDetail(customerId);
  }

  @Post('sessions')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Iniciar o retomar sesión de atención telefónica para un cliente',
  })
  @ApiResponse({
    status: 201,
    description: 'Sesión de atención iniciada con auditoría',
  })
  async startSupportSession(
    @CurrentUser() user: AuthUserContext,
    @Body() dto: StartSupportSessionDto,
    @Headers('x-correlation-id') correlationIdHeader?: string,
  ): Promise<SupportSessionDto> {
    const correlationId = correlationIdHeader || crypto.randomUUID();
    return this.supportService.startSupportSession(
      user.id,
      dto.customerId,
      correlationId,
      dto.notes,
    );
  }

  @Get('sessions/active')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Obtener la sesión de atención activa del agente autenticado',
  })
  @ApiResponse({ status: 200, description: 'Sesión activa actual o null' })
  async getActiveSession(
    @CurrentUser() user: AuthUserContext,
  ): Promise<SupportSessionDto | null> {
    return this.supportService.getActiveSession(user.id);
  }

  @Get('sessions/active/cart')
  async getActiveSupportCart(
    @CurrentUser() user: AuthUserContext,
  ): Promise<CartDto> {
    const session = await this.supportService.requireActiveSession(user.id);
    const cart = await this.cartUseCases.getOrCreateCart(
      session.customerId,
      'CALL_CENTER',
    );
    await this.supportService.auditCartAction(session, user.id, 'VIEW_CART', {
      cartVersion: cart.version,
    });
    return cart;
  }

  @Post('sessions/active/cart/items')
  async addActiveSupportCartItem(
    @CurrentUser() user: AuthUserContext,
    @Body() dto: AddItemToCartDto,
  ): Promise<CartDto> {
    const session = await this.supportService.requireActiveSession(user.id);
    const cart = await this.cartUseCases.addItem(
      session.customerId,
      'CALL_CENTER',
      dto,
    );
    await this.supportService.auditCartAction(session, user.id, 'ADD_ITEM', {
      skuId: dto.skuId,
      skuCode: dto.skuCode,
      quantity: dto.quantity,
      cartVersion: cart.version,
    });
    return cart;
  }

  @Patch('sessions/active/cart/items/:sku')
  async updateActiveSupportCartItem(
    @CurrentUser() user: AuthUserContext,
    @Param('sku') sku: string,
    @Body() dto: UpdateCartItemDto,
  ): Promise<CartDto> {
    const session = await this.supportService.requireActiveSession(user.id);
    const cart = await this.cartUseCases.updateItemQuantity(
      session.customerId,
      'CALL_CENTER',
      sku,
      dto,
    );
    await this.supportService.auditCartAction(session, user.id, 'UPDATE_ITEM', {
      sku,
      quantity: dto.quantity,
      cartVersion: cart.version,
    });
    return cart;
  }

  @Delete('sessions/active/cart/items/:sku')
  async removeActiveSupportCartItem(
    @CurrentUser() user: AuthUserContext,
    @Param('sku') sku: string,
    @Query('expectedVersion') expectedVersion?: string,
  ): Promise<CartDto> {
    const session = await this.supportService.requireActiveSession(user.id);
    const cart = await this.cartUseCases.removeItem(
      session.customerId,
      'CALL_CENTER',
      sku,
      expectedVersion === undefined ? undefined : Number(expectedVersion),
    );
    await this.supportService.auditCartAction(session, user.id, 'REMOVE_ITEM', {
      sku,
      cartVersion: cart.version,
    });
    return cart;
  }

  @Delete('sessions/active/cart')
  async clearActiveSupportCart(
    @CurrentUser() user: AuthUserContext,
    @Query('expectedVersion') expectedVersion?: string,
  ): Promise<CartDto> {
    const session = await this.supportService.requireActiveSession(user.id);
    const cart = await this.cartUseCases.clearCart(
      session.customerId,
      'CALL_CENTER',
      expectedVersion === undefined ? undefined : Number(expectedVersion),
    );
    await this.supportService.auditCartAction(session, user.id, 'CLEAR_CART', {
      cartVersion: cart.version,
    });
    return cart;
  }

  @Patch('sessions/:sessionId/close')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Finalizar sesión de atención telefónica' })
  @ApiParam({ name: 'sessionId', description: 'ID de la sesión de atención' })
  @ApiResponse({ status: 200, description: 'Sesión finalizada y auditada' })
  async closeSupportSession(
    @CurrentUser() user: AuthUserContext,
    @Param('sessionId') sessionId: string,
    @Body() dto: CloseSupportSessionDto,
  ): Promise<SupportSessionDto> {
    return this.supportService.closeSupportSession(
      user.id,
      sessionId,
      dto.notes,
    );
  }

  @Get('customers/:customerId/audit')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Consultar registro de auditoría de atención de un cliente',
  })
  @ApiParam({ name: 'customerId', description: 'ID del cliente' })
  @ApiResponse({ status: 200, description: 'Historial de auditoría' })
  async getCustomerAuditLogs(
    @Param('customerId') customerId: string,
  ): Promise<SupportAuditLogDto[]> {
    return this.supportService.getCustomerAuditLogs(customerId);
  }
}
