import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsPositive, IsString, Min } from 'class-validator';
import type { PriceDto } from '../catalog/catalog.contracts.js';
import type { CartSnapshot } from './cart-snapshot.js';

export interface CartItemDto {
  id: string;
  skuId: string;
  skuCode: string;
  productName: string;
  productSlug: string;
  brand?: string;
  attributes: Record<string, string>;
  imageUrl?: string;
  unitPrice: PriceDto;
  quantity: number;
  subtotal: PriceDto;
}

export interface CartDto {
  id: string;
  customerId: string;
  channel: 'WEB' | 'CALL_CENTER';
  version: number;
  items: CartItemDto[];
  subtotal: PriceDto;
  total: PriceDto;
  totalItems: number;
  snapshot: CartSnapshot;
  updatedAt: string;
}

export class AddItemToCartDto {
  @ApiPropertyOptional({ description: 'ID del SKU a agregar' })
  @IsOptional()
  @IsString()
  skuId?: string;

  @ApiPropertyOptional({
    description: 'Código del SKU a agregar (ej. NV-PRO-4821-BLK)',
  })
  @IsOptional()
  @IsString()
  skuCode?: string;

  @ApiProperty({ description: 'Cantidad a agregar', default: 1 })
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  @Min(1)
  quantity: number = 1;

  @ApiPropertyOptional({
    description:
      'Versión esperada del carrito para control optimista de concurrencia',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  expectedVersion?: number;
}

export class UpdateCartItemDto {
  @ApiProperty({
    description: 'Nueva cantidad total del ítem (0 para eliminar)',
  })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  quantity: number;

  @ApiPropertyOptional({
    description:
      'Versión esperada del carrito para control optimista de concurrencia',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  expectedVersion?: number;
}
