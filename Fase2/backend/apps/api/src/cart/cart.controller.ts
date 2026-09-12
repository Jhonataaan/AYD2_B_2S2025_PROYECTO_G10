import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthUserContext } from '@sgo/contracts';
import { AddItemToCartDto, CartDto, UpdateCartItemDto } from '@sgo/contracts';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import {
  CART_USE_CASES,
  type CartUseCases,
} from './application/ports/cart-use-cases.port.js';

@ApiTags('Cart')
@Controller('carts')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class CartController {
  constructor(
    @Inject(CART_USE_CASES) private readonly cartService: CartUseCases,
  ) {}

  @Get('current')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Obtener el carrito activo del cliente autenticado con recálculo de totales',
  })
  @ApiQuery({
    name: 'customerId',
    required: false,
    description: 'ID de cliente (solo para Call Center / Admin)',
  })
  @ApiResponse({
    status: 200,
    description: 'Carrito activo y snapshot inmutable',
  })
  async getCurrentCart(
    @CurrentUser() user: AuthUserContext,
    @Query('customerId') targetCustomerId?: string,
  ): Promise<CartDto> {
    const customerId = this.resolveCustomerId(user, targetCustomerId);
    const channel = user.channel === 'CALL_CENTER' ? 'CALL_CENTER' : 'WEB';
    return this.cartService.getOrCreateCart(customerId, channel);
  }

  @Post('current/items')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Agregar un ítem al carrito (acumulativo e idempotente)',
  })
  @ApiQuery({
    name: 'customerId',
    required: false,
    description: 'ID de cliente (solo para Call Center / Admin)',
  })
  @ApiResponse({ status: 200, description: 'Carrito actualizado' })
  @ApiResponse({
    status: 409,
    description: 'Conflicto de concurrencia optimista (CART_VERSION_CONFLICT)',
  })
  async addItem(
    @CurrentUser() user: AuthUserContext,
    @Body() dto: AddItemToCartDto,
    @Query('customerId') targetCustomerId?: string,
  ): Promise<CartDto> {
    const customerId = this.resolveCustomerId(user, targetCustomerId);
    const channel = user.channel === 'CALL_CENTER' ? 'CALL_CENTER' : 'WEB';
    return this.cartService.addItem(customerId, channel, dto);
  }

  @Patch('current/items/:sku')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Modificar la cantidad de un ítem en el carrito con control de versión',
  })
  @ApiParam({ name: 'sku', description: 'UUID o Código del SKU' })
  @ApiQuery({
    name: 'customerId',
    required: false,
    description: 'ID de cliente (solo para Call Center / Admin)',
  })
  @ApiResponse({ status: 200, description: 'Carrito actualizado' })
  @ApiResponse({
    status: 409,
    description: 'Conflicto de concurrencia optimista (CART_VERSION_CONFLICT)',
  })
  async updateItemQuantity(
    @CurrentUser() user: AuthUserContext,
    @Param('sku') sku: string,
    @Body() dto: UpdateCartItemDto,
    @Query('customerId') targetCustomerId?: string,
  ): Promise<CartDto> {
    const customerId = this.resolveCustomerId(user, targetCustomerId);
    const channel = user.channel === 'CALL_CENTER' ? 'CALL_CENTER' : 'WEB';
    return this.cartService.updateItemQuantity(customerId, channel, sku, dto);
  }

  @Delete('current/items/:sku')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Eliminar un ítem específico del carrito' })
  @ApiParam({ name: 'sku', description: 'UUID o Código del SKU' })
  @ApiQuery({
    name: 'customerId',
    required: false,
    description: 'ID de cliente (solo para Call Center / Admin)',
  })
  @ApiQuery({
    name: 'expectedVersion',
    required: false,
    description: 'Versión esperada del carrito',
  })
  @ApiResponse({
    status: 200,
    description: 'Carrito actualizado tras eliminación',
  })
  async removeItem(
    @CurrentUser() user: AuthUserContext,
    @Param('sku') sku: string,
    @Query('customerId') targetCustomerId?: string,
    @Query('expectedVersion') expectedVersion?: number,
  ): Promise<CartDto> {
    const customerId = this.resolveCustomerId(user, targetCustomerId);
    const channel = user.channel === 'CALL_CENTER' ? 'CALL_CENTER' : 'WEB';
    const versionNum = expectedVersion
      ? parseInt(expectedVersion.toString(), 10)
      : undefined;
    return this.cartService.removeItem(customerId, channel, sku, versionNum);
  }

  @Delete('current')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Vaciar todos los ítems del carrito' })
  @ApiQuery({
    name: 'customerId',
    required: false,
    description: 'ID de cliente (solo para Call Center / Admin)',
  })
  @ApiQuery({
    name: 'expectedVersion',
    required: false,
    description: 'Versión esperada del carrito',
  })
  @ApiResponse({ status: 200, description: 'Carrito vaciado' })
  async clearCart(
    @CurrentUser() user: AuthUserContext,
    @Query('customerId') targetCustomerId?: string,
    @Query('expectedVersion') expectedVersion?: number,
  ): Promise<CartDto> {
    const customerId = this.resolveCustomerId(user, targetCustomerId);
    const channel = user.channel === 'CALL_CENTER' ? 'CALL_CENTER' : 'WEB';
    const versionNum = expectedVersion
      ? parseInt(expectedVersion.toString(), 10)
      : undefined;
    return this.cartService.clearCart(customerId, channel, versionNum);
  }

  private resolveCustomerId(
    user: AuthUserContext,
    targetCustomerId?: string,
  ): string {
    const isStaff = user.roles.some((r) =>
      ['CALL_CENTER', 'ADMIN'].includes(r),
    );
    if (isStaff && targetCustomerId && targetCustomerId.trim() !== '') {
      return targetCustomerId.trim();
    }

    if (!user.customerId) {
      throw new UnauthorizedException(
        'El usuario autenticado no tiene un perfil de cliente asociado.',
      );
    }

    return user.customerId;
  }
}
