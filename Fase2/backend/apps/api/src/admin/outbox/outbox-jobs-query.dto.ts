import {
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { PageQueryDto } from '@sgo/platform';
import { OUTBOX_JOB_STATUSES } from '@sgo/outbox';
import type { OutboxJobStatus } from '@sgo/outbox';

export class OutboxJobsQueryDto extends PageQueryDto {
  @IsOptional()
  @IsIn(OUTBOX_JOB_STATUSES)
  status?: OutboxJobStatus;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  jobType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  aggregateId?: string;

  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/(?:Z|[+-]\d{2}:\d{2})$/i)
  createdFrom?: string;

  @IsOptional()
  @IsDateString({ strict: true })
  @Matches(/(?:Z|[+-]\d{2}:\d{2})$/i)
  createdBefore?: string;
}
