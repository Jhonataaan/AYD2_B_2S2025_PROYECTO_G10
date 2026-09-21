import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import type { Money } from '../common/operation-context.js';
import type { PaymentMethod } from './payment.port.js';

export const PAYMENT_METHODS: readonly PaymentMethod[] = [
  'CARD',
  'BANK_TRANSFER',
  'DIGITAL_WALLET',
];

export const PAYMENT_STATUSES = [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'UNKNOWN',
  'REFUND_PENDING',
  'REFUNDED',
] as const;

export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export type PaymentAttemptKind = 'CHARGE' | 'REFUND';

export type PaymentAttemptStatus =
  'PENDING' | 'APPROVED' | 'REJECTED' | 'UNKNOWN' | 'REFUNDED';

/** Alias ficticio de 4 a 100 caracteres; se rechaza cualquier valor con forma de PAN (13 a 19 dígitos). */
export const PAYMENT_TOKEN_PATTERN = /^(?!\d{13,19}$)[A-Za-z0-9_-]{4,100}$/;

export class CreatePaymentRequestDto {
  @ApiProperty({ enum: PAYMENT_METHODS })
  @IsIn(PAYMENT_METHODS)
  method!: PaymentMethod;

  @ApiPropertyOptional({
    description:
      'Alias tokenizado de la tarjeta (obligatorio con CARD). Nunca el número ni el CVV.',
    example: 'tok_demo_visa',
  })
  @ValidateIf((request: CreatePaymentRequestDto) => request.method === 'CARD')
  @IsString()
  @Matches(PAYMENT_TOKEN_PATTERN, {
    message:
      'paymentToken debe ser un alias de 4 a 100 caracteres y no puede ser un número de tarjeta.',
  })
  paymentToken?: string;

  @ApiPropertyOptional({
    description: 'Referencia del comprobante (transferencia o billetera).',
    example: 'BAC-123456',
  })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  @Matches(/^[A-Za-z0-9 ._-]{3,60}$/, {
    message:
      'reference solo admite letras, números, espacios, punto, guion y guion bajo.',
  })
  reference?: string;
}

export class RefundPaymentRequestDto {
  @ApiPropertyOptional({
    description:
      'Monto a reembolsar en unidades menores; si se omite, el saldo pendiente.',
    example: 5000,
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1_000_000_000_000)
  amountMinor?: number;

  @ApiPropertyOptional({ description: 'Motivo del reembolso.' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}

/** Vista segura del intento para Finanzas: sin llaves del proveedor ni datos de tarjeta. */
export interface PaymentAttemptDto {
  id: string;
  kind: PaymentAttemptKind;
  attemptNumber: number;
  status: PaymentAttemptStatus;
  amount: Money;
  errorCode: string | null;
  channel: string;
  correlationId: string;
  startedAt: string;
  finishedAt: string | null;
}

export interface PaymentDto {
  id: string;
  orderId: string;
  method: PaymentMethod;
  status: PaymentStatus;
  amount: Money;
  amountFormatted: string;
  refundedAmount: Money;
  /** Referencia del comprobante o de la pasarela. */
  reference: string | null;
  failureCode: string | null;
  /** Mensaje apto para el cliente; nunca expone detalles técnicos del proveedor. */
  failureMessage: string | null;
  createdAt: string;
  updatedAt: string;
  /** Solo para FINANCE y ADMIN. */
  attempts?: PaymentAttemptDto[];
}
