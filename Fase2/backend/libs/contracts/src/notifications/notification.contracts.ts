import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import type { OrderStatus } from '../orders/order.contracts.js';
import type {
  IncidentStatus,
  IncidentType,
} from '../incidents/incident.contracts.js';
import type { ShipmentStatus } from '../logistics/shipments.contracts.js';
import type { PaymentStatus } from '../payments/payment.contracts.js';

export const NOTIFICATION_CHANNELS = ['EMAIL', 'SMS', 'PUSH'] as const;
export type NotificationChannelName = (typeof NOTIFICATION_CHANNELS)[number];

export const NOTIFICATION_DELIVERY_STATUSES = [
  'PENDING',
  'SENT',
  'FAILED',
] as const;
export type NotificationDeliveryStatus =
  (typeof NOTIFICATION_DELIVERY_STATUSES)[number];

export interface OrderStatusNotificationPayload extends Record<
  string,
  unknown
> {
  statusHistoryId: string;
  orderId: string;
  userId: string;
  orderNumber: string;
  previousStatus: OrderStatus;
  newStatus: OrderStatus;
}

export interface IncidentStatusNotificationPayload extends Record<
  string,
  unknown
> {
  incidentId: string;
  userId: string;
  orderId: string;
  incidentNumber: string;
  type: IncidentType;
  status: IncidentStatus;
}

export interface ShipmentIncidentNotificationPayload extends Record<
  string,
  unknown
> {
  shipmentId: string;
  orderId: string;
  userId: string;
  orderNumber: string;
  status: Extract<ShipmentStatus, 'INCIDENT'>;
}

export interface PaymentStatusNotificationPayload extends Record<
  string,
  unknown
> {
  paymentId: string;
  orderId: string;
  userId: string;
  previousStatus: Extract<PaymentStatus, 'PENDING' | 'UNKNOWN'>;
  newStatus: Extract<PaymentStatus, 'UNKNOWN' | 'REJECTED'>;
}

export function paymentStatusNotificationDeduplicationKey(
  paymentId: string,
  status: PaymentStatusNotificationPayload['newStatus'],
): string {
  return `payment-status:${paymentId}:${status}`;
}

export class NotificationHistoryQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  orderId?: string;

  @ApiPropertyOptional({ enum: NOTIFICATION_CHANNELS })
  @IsOptional()
  @IsIn(NOTIFICATION_CHANNELS)
  channel?: NotificationChannelName;

  @ApiPropertyOptional({ enum: NOTIFICATION_DELIVERY_STATUSES })
  @IsOptional()
  @IsIn(NOTIFICATION_DELIVERY_STATUSES)
  status?: NotificationDeliveryStatus;

  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @ApiPropertyOptional({ minimum: 1, maximum: 50, default: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit = 10;
}

export class UpdateNotificationPreferencesDto {
  @ApiProperty({
    description: 'Permitir notificaciones por correo electrónico',
  })
  @IsBoolean()
  email!: boolean;

  @ApiProperty({ description: 'Permitir notificaciones por SMS' })
  @IsBoolean()
  sms!: boolean;

  @ApiProperty({ description: 'Permitir notificaciones push' })
  @IsBoolean()
  push!: boolean;
}

export class NotificationPreferencesDto {
  @ApiProperty()
  email!: boolean;

  @ApiProperty()
  sms!: boolean;

  @ApiProperty()
  push!: boolean;

  @ApiProperty({ nullable: true, format: 'date-time' })
  updatedAt!: string | null;
}

export class NotificationHistoryItemDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiPropertyOptional({ format: 'uuid' })
  orderId?: string;

  @ApiProperty({ description: 'Tipo de evento asociado a la notificación' })
  eventType!: string;

  @ApiProperty({ enum: NOTIFICATION_CHANNELS })
  channel!: NotificationChannelName;

  @ApiProperty({ enum: NOTIFICATION_DELIVERY_STATUSES })
  status!: NotificationDeliveryStatus;

  @ApiProperty({ minimum: 1 })
  payloadVersion!: number;

  @ApiProperty({ minimum: 0 })
  attemptCount!: number;

  @ApiPropertyOptional({
    description: 'Código de error sanitizado, sin detalle del mensaje',
  })
  sanitizedErrorCode?: string;

  @ApiProperty({ format: 'date-time' })
  createdAt!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;

  @ApiPropertyOptional({ format: 'date-time' })
  sentAt?: string;
}

export class NotificationHistoryResultDto {
  @ApiProperty({ type: [NotificationHistoryItemDto] })
  items!: NotificationHistoryItemDto[];

  @ApiProperty()
  total!: number;

  @ApiProperty()
  page!: number;

  @ApiProperty()
  limit!: number;

  @ApiProperty()
  totalPages!: number;
}
