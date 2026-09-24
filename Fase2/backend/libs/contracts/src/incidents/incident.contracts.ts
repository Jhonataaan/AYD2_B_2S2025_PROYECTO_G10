import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export type IncidentType = 'CHANGE' | 'RETURN' | 'DELIVERY_CHANGE';

export type IncidentStatus =
  | 'REPORTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'PROCESSED'
  | 'COMPENSATING_PENDING'
  | 'CANCELLED';

export class CreateIncidentItemDto {
  @ApiProperty({ description: 'ID del ítem de la orden original' })
  @IsUUID()
  @IsNotEmpty()
  orderItemId!: string;

  @ApiProperty({ description: 'Cantidad a cambiar o devolver', example: 1 })
  @IsInt()
  @Min(1)
  quantity!: number;
}

export class CreateIncidentDto {
  @ApiProperty({
    description: 'Tipo de incidencia',
    enum: ['CHANGE', 'RETURN', 'DELIVERY_CHANGE'],
    example: 'RETURN',
  })
  @IsEnum(['CHANGE', 'RETURN', 'DELIVERY_CHANGE'] as const, {
    message: 'type debe ser CHANGE, RETURN o DELIVERY_CHANGE',
  })
  @IsNotEmpty()
  type!: IncidentType;

  @ApiProperty({
    description: 'Motivo del reclamo, cambio o devolución',
    example: 'Producto defectuoso de fábrica / solicitud de talla distinta',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reason!: string;

  @ApiPropertyOptional({
    description: 'Evidencia o enlace a fotografía/documento',
    example: 'https://storage.megastore.com/evidences/damage_photo.jpg',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  evidenceUrl?: string;

  @ApiPropertyOptional({
    description: 'Ítems afectados (obligatorio para CHANGE y RETURN)',
    type: [CreateIncidentItemDto],
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateIncidentItemDto)
  items?: CreateIncidentItemDto[];
}

export class ApproveIncidentDto {
  @ApiPropertyOptional({
    description: 'Notas o comentarios de aprobación',
    example: 'Aprobado según políticas de garantía de 30 días.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class RejectIncidentDto {
  @ApiProperty({
    description: 'Motivo del rechazo de la incidencia',
    example: 'Fuera del período de garantía o daño por mal uso.',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  reason!: string;
}

export class ProcessIncidentDto {
  @ApiPropertyOptional({
    description:
      'Código de ubicación de bodega o tienda donde reingresará el stock',
    example: 'STORE-20',
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(10)
  locationId?: string;

  @ApiPropertyOptional({
    description: 'Notas de resolución y compensación',
    example: 'Reembolso procesado en PayKlik y stock devuelto a bodega.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class IncidentQueryDto {
  @ApiPropertyOptional({
    description: 'Filtrar por tipo de incidencia',
    enum: ['CHANGE', 'RETURN', 'DELIVERY_CHANGE'],
  })
  @IsOptional()
  @IsEnum(['CHANGE', 'RETURN', 'DELIVERY_CHANGE'])
  type?: IncidentType;

  @ApiPropertyOptional({
    description: 'Filtrar por estado de incidencia',
    enum: [
      'REPORTED',
      'APPROVED',
      'REJECTED',
      'PROCESSED',
      'COMPENSATING_PENDING',
      'CANCELLED',
    ],
  })
  @IsOptional()
  @IsEnum([
    'REPORTED',
    'APPROVED',
    'REJECTED',
    'PROCESSED',
    'COMPENSATING_PENDING',
    'CANCELLED',
  ])
  status?: IncidentStatus;

  @ApiPropertyOptional({ description: 'Filtrar por ID de orden' })
  @IsOptional()
  @IsUUID()
  orderId?: string;

  @ApiPropertyOptional({ description: 'Filtrar por ID de cliente' })
  @IsOptional()
  @IsUUID()
  customerId?: string;

  @ApiPropertyOptional({ description: 'Página actual', default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({ description: 'Cantidad por página', default: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit: number = 10;
}

export interface IncidentItemDto {
  id: string;
  incidentId: string;
  orderItemId: string;
  skuId: string;
  skuCode: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  unitPriceFormatted: string;
  subtotal: number;
  subtotalFormatted: string;
  /** ID del movimiento de inventario asociado al reingreso de este ítem. */
  inventoryMovementId?: string;
  createdAt: string;
}

export interface IncidentDto {
  id: string;
  incidentNumber: string;
  orderId: string;
  orderNumber?: string;
  customerId: string;
  customerName?: string;
  customerEmail?: string;
  type: IncidentType;
  status: IncidentStatus;
  reason: string;
  evidenceUrl?: string;
  resolutionNotes?: string;
  refundAmount?: number;
  refundAmountFormatted?: string;
  refundCurrency: string;
  refundPaymentId?: string;
  /** Referencia de compatibilidad al primer movimiento; el detalle está en cada ítem. */
  inventoryMovementId?: string;
  assignedAgentId?: string;
  items: IncidentItemDto[];
  createdAt: string;
  updatedAt: string;
}

export interface IncidentSummaryDto {
  id: string;
  incidentNumber: string;
  orderId: string;
  orderNumber?: string;
  customerId: string;
  customerName?: string;
  type: IncidentType;
  status: IncidentStatus;
  reason: string;
  itemsCount: number;
  refundAmount?: number;
  refundAmountFormatted?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedIncidentsResultDto {
  items: IncidentSummaryDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}
