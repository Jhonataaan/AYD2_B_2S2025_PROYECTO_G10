import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export interface CategoryDto {
  id: string;
  name: string;
  slug: string;
  description?: string;
  icon?: string;
  productCount?: number;
}

export interface PriceDto {
  /** Legacy whole-unit value retained for cart compatibility. Use amountMinor for exact arithmetic. */
  amount: number;
  amountMinor?: number;
  currency: string;
  formatted: string;
}

export interface SkuDto {
  id: string;
  code: string;
  name: string;
  attributes: Record<string, string>;
  imageUrl?: string;
  price: PriceDto;
  active: boolean;
}

export interface ProductSummaryDto {
  id: string;
  name: string;
  slug: string;
  description: string;
  brand?: string;
  imageUrl?: string;
  category: CategoryDto;
  primarySku: {
    id: string;
    code: string;
    name: string;
  };
  price: PriceDto;
  active: boolean;
}

export interface ProductDetailDto {
  id: string;
  name: string;
  slug: string;
  description: string;
  brand?: string;
  imageUrl?: string;
  category: CategoryDto;
  skus: SkuDto[];
  active: boolean;
}

export class ProductQueryDto {
  @ApiPropertyOptional({
    description: 'Búsqueda por nombre, marca o código de SKU',
  })
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional({ description: 'Slug o ID de categoría' })
  @IsOptional()
  @IsString()
  category?: string;

  @ApiPropertyOptional({ description: 'Número de página', default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({
    description: 'Cantidad de elementos por página',
    default: 12,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit: number = 12;

  @ApiPropertyOptional({
    description: 'Criterio de ordenamiento',
    enum: ['price_asc', 'price_desc', 'name_asc', 'newest'],
    default: 'newest',
  })
  @IsOptional()
  @IsString()
  sort?: 'price_asc' | 'price_desc' | 'name_asc' | 'newest' = 'newest';
}

export interface PaginatedMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaginatedProductsResponse {
  data: ProductSummaryDto[];
  meta: PaginatedMeta;
}
