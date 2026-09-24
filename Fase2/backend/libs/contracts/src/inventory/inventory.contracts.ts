import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import type { ProductRef } from '../products/product-ref.js';

export const LOCATION_TYPES = ['STORE', 'DC'] as const;
export type LocationType = (typeof LOCATION_TYPES)[number];

export const MOVEMENT_TYPES = ['INBOUND', 'OUTBOUND', 'ADJUSTMENT'] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

export interface LocationDto {
  /** Identificador de negocio, ej. 'STORE-07' o 'DC-01'. También es la PK. */
  id: string;
  name: string;
  type: LocationType;
}

export interface InventoryBalanceDto {
  location: LocationDto;
  physical: number;
  reserved: number;
  available: number;
  updatedAt: string;
}

export interface InventoryBalanceRowDto extends InventoryBalanceDto {
  skuId: string;
  skuCode: string;
  product: ProductRef;
}

export interface PaginatedInventoryBalancesResponse {
  data: InventoryBalanceRowDto[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface SkuAvailabilityDto {
  skuId: string;
  skuCode: string;
  product: ProductRef;
  totalPhysical: number;
  totalReserved: number;
  totalAvailable: number;
  /** Siempre una fila por cada ubicación activa (32 tiendas + 2 CDs). */
  balances: InventoryBalanceDto[];
}

export interface InventoryMovementDto {
  id: string;
  skuId: string;
  skuCode: string;
  locationId: string;
  type: MovementType;
  /** Delta firmado ya aplicado a `physical` (negativo para OUTBOUND). */
  quantity: number;
  reason: string;
  /** Usuario que registró el movimiento; null si lo originó un proceso del sistema. */
  actorId: string | null;
  /** Actor de sistema (p. ej. 'worker:shipment-dispatch') cuando no hay usuario. */
  actorSystem: string | null;
  correlationId: string;
  idempotencyKey: string;
  physicalAfter: number;
  reservedAfter: number;
  availableAfter: number;
  createdAt: string;
}

export interface PaginatedInventoryMovementsResponse {
  data: InventoryMovementDto[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export class InventoryQueryDto {
  @ApiPropertyOptional({
    description: 'Búsqueda por código de SKU o nombre de producto',
  })
  @IsOptional()
  @IsString()
  q?: string;

  @ApiPropertyOptional({ description: 'ID de ubicación, ej. STORE-07, DC-01' })
  @IsOptional()
  @IsString()
  locationId?: string;

  @ApiPropertyOptional({ enum: LOCATION_TYPES })
  @IsOptional()
  @IsIn(LOCATION_TYPES)
  locationType?: LocationType;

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

export class InventoryMovementsQueryDto {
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

export class CreateInventoryMovementDto {
  @ApiProperty({ description: 'UUID o código del SKU' })
  @IsString()
  @IsNotEmpty()
  skuId!: string;

  @ApiProperty({ description: 'ID de la ubicación, ej. STORE-07, DC-01' })
  @IsString()
  @IsNotEmpty()
  locationId!: string;

  @ApiProperty({ enum: MOVEMENT_TYPES })
  @IsIn(MOVEMENT_TYPES)
  type!: MovementType;

  @ApiProperty({
    description:
      'Magnitud del movimiento. INBOUND/OUTBOUND deben ser positivos (el signo lo determina "type"); ADJUSTMENT puede ser positivo o negativo.',
  })
  @IsInt()
  quantity!: number;

  @ApiProperty({ description: 'Motivo del movimiento' })
  @IsString()
  @IsNotEmpty()
  reason!: string;
}
