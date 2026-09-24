import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import type { MovementType } from '../inventory/inventory.contracts.js';

/** Espejo de OutboxJobStatus (@sgo/outbox); contracts no depende de outbox. */
export const POS_DELIVERY_STATUSES = [
  'PENDING',
  'PROCESSING',
  'RETRY_SCHEDULED',
  'SUCCESS',
  'DEAD_LETTER',
] as const;
export type PosDeliveryStatus = (typeof POS_DELIVERY_STATUSES)[number];

/**
 * Evento saliente de inventario hacia el POS Simulator (SGO2-10), publicado
 * por SGO2-8 (createMovement) cuando el movimiento ocurre en una tienda
 * (STORE-XX). Un job por (movimiento, tienda); nunca un fan-out a las 32.
 */
export const POS_INVENTORY_EVENT_JOB_TYPE = 'pos.inventory-event.v1';

export interface PosInventoryEventJobPayload extends Record<string, unknown> {
  eventId: string;
  storeId: string;
  skuCode: string;
  movementType: MovementType;
  quantity: number;
  movementId: string;
}

export interface PosDeliveryDto {
  id: string;
  eventId: string;
  storeId: string;
  movementId: string | null;
  skuId: string | null;
  skuCode: string | null;
  productName: string | null;
  ack: boolean;
  ackedAt: string | null;
  outboxJobId: string;
  /** Leídos por JOIN desde integration.outbox_jobs; una sola fuente de verdad. */
  status: PosDeliveryStatus;
  attemptsInCycle: number;
  nextAttemptAt: string | null;
  lastErrorSanitized: string | null;
  correlationId: string;
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedPosDeliveriesResponse {
  data: PosDeliveryDto[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

export class PosDeliveriesQueryDto {
  @ApiPropertyOptional({ enum: POS_DELIVERY_STATUSES })
  @IsOptional()
  @IsIn(POS_DELIVERY_STATUSES)
  status?: PosDeliveryStatus;

  @ApiPropertyOptional({ description: 'ID de tienda, ej. STORE-07' })
  @IsOptional()
  @IsString()
  storeId?: string;

  @ApiPropertyOptional({ description: 'UUID o código del SKU' })
  @IsOptional()
  @IsString()
  sku?: string;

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
