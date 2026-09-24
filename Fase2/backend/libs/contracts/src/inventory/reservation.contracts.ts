import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import type { ReservationStatus } from './inventory-reservation.port.js';

export const RESERVATION_STATUSES = [
  'ACTIVE',
  'CONSUMED',
  'RELEASED',
  'EXPIRED',
] as const;

export interface ReservationItemDto {
  skuId: string;
  skuCode: string;
  productName: string;
  quantity: number;
  locationId: string;
}

export interface ReservationDto {
  id: string;
  status: ReservationStatus;
  expiresAt: string;
  cartId: string | null;
  customerId: string;
  channel: 'WEB' | 'CALL_CENTER';
  items: ReservationItemDto[];
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedReservationsResponse {
  data: ReservationDto[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export class ReservationItemInputDto {
  @ApiProperty({ description: 'UUID o código del SKU' })
  @IsString()
  @IsNotEmpty()
  skuId!: string;

  @ApiProperty({ description: 'Cantidad a reservar, debe ser mayor a 0' })
  @IsInt()
  @Min(1)
  quantity!: number;
}

export class CreateReservationDto {
  @ApiPropertyOptional({
    enum: ['WEB', 'CALL_CENTER'],
    description: 'Canal de origen; por defecto WEB',
  })
  @IsOptional()
  @IsIn(['WEB', 'CALL_CENTER'])
  channel?: 'WEB' | 'CALL_CENTER';

  @ApiPropertyOptional({
    type: [ReservationItemInputDto],
    description:
      'Ítems explícitos a reservar. Si se omite, se usa el carrito vigente del cliente autenticado.',
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReservationItemInputDto)
  items?: ReservationItemInputDto[];
}

export class ReservationsQueryDto {
  @ApiPropertyOptional({ enum: RESERVATION_STATUSES })
  @IsOptional()
  @IsIn(RESERVATION_STATUSES)
  status?: (typeof RESERVATION_STATUSES)[number];

  @ApiPropertyOptional({ description: 'UUID del cliente' })
  @IsOptional()
  @IsString()
  customerId?: string;

  @ApiPropertyOptional({ description: 'UUID o código del SKU' })
  @IsOptional()
  @IsString()
  sku?: string;

  @ApiPropertyOptional({ description: 'UUID de la orden asociada' })
  @IsOptional()
  @IsString()
  orderId?: string;

  @ApiPropertyOptional({ description: 'Número de página', default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({
    description: 'Cantidad de elementos por página',
    default: 20,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 20;
}
