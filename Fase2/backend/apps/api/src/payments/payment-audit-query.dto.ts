import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { PageQueryDto } from '@sgo/platform';
import {
  PAYMENT_AUDIT_KINDS,
  PAYMENT_AUDIT_RESULTS,
  type ChannelName,
  type PaymentAttemptKind,
  type PaymentAuditResult,
} from '@sgo/contracts';

const AUDIT_CHANNELS: readonly ChannelName[] = ['WEB', 'CALL_CENTER', 'INTERNAL'];

export class PaymentAuditQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  orderId?: string;

  @ApiPropertyOptional({ description: 'Número de orden, coincidencia exacta.' })
  @IsOptional()
  @IsString()
  @MaxLength(32)
  orderNumber?: string;

  @ApiPropertyOptional({ enum: AUDIT_CHANNELS })
  @IsOptional()
  @IsIn(AUDIT_CHANNELS)
  channel?: ChannelName;

  @ApiPropertyOptional({ enum: PAYMENT_AUDIT_KINDS })
  @IsOptional()
  @IsIn(PAYMENT_AUDIT_KINDS)
  kind?: PaymentAttemptKind;

  @ApiPropertyOptional({ enum: PAYMENT_AUDIT_RESULTS })
  @IsOptional()
  @IsIn(PAYMENT_AUDIT_RESULTS)
  result?: PaymentAuditResult;

  @ApiPropertyOptional({
    description: 'Instante ISO-8601 con zona horaria explícita (inclusivo).',
  })
  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/(?:Z|[+-]\d{2}:\d{2})$/i)
  createdFrom?: string;

  @ApiPropertyOptional({
    description: 'Instante ISO-8601 con zona horaria explícita (exclusivo).',
  })
  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/(?:Z|[+-]\d{2}:\d{2})$/i)
  createdBefore?: string;
}
