import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { PageResult } from '@sgo/platform';
import {
  And,
  LessThan,
  MoreThanOrEqual,
  Repository,
  type FindOperator,
  type FindOptionsWhere,
} from 'typeorm';
import type { OutboxJobAttemptStatus } from '../domain/outbox-job-attempt-status.js';
import type { OutboxJobStatus } from '../domain/outbox-job-status.js';
import { OutboxJobAttemptEntity } from '../infrastructure/persistence/outbox-job-attempt.entity.js';
import { OutboxJobEntity } from '../infrastructure/persistence/outbox-job.entity.js';
import {
  projectOutboxPayload,
  type SafeOutboxPayload,
} from './outbox-payload-projection.js';

const MAX_PAGE_SIZE = 100;
const MAX_QUERY_OFFSET = 100_000;

export interface FindOutboxJobsOptions {
  page: number;
  pageSize: number;
  status?: OutboxJobStatus;
  jobType?: string;
  aggregateId?: string;
  createdFrom?: string;
  createdBefore?: string;
}

export interface OutboxJobSummary {
  id: string;
  jobType: string;
  aggregateType: string;
  aggregateId: string;
  correlationId: string | null;
  status: OutboxJobStatus;
  attemptCount: number;
  nextAttemptAt: Date;
  lastErrorSanitized: string | null;
  createdAt: Date;
  updatedAt: Date;
  processedAt: Date | null;
}

export interface OutboxJobDetail extends OutboxJobSummary {
  payloadVersion: number;
  leaseExpiresAt: Date | null;
  /** Solo existe cuando el payload pasa la proyección allowlistada. */
  payload?: SafeOutboxPayload;
}

export interface OutboxJobAttemptSummary {
  attemptNumber: number;
  status: OutboxJobAttemptStatus;
  startedAt: Date;
  finishedAt: Date | null;
  errorSanitized: string | null;
}

export interface OutboxPanelMetrics {
  pendingCount: number;
  retryScheduledCount: number;
  retryAttemptCount: number;
  deadLetterCount: number;
  oldestActiveJobCreatedAt: Date | null;
  asOf: Date;
}

interface OutboxPanelMetricsRow {
  pendingCount: string | number | null;
  retryScheduledCount: string | number | null;
  retryAttemptCount: string | number | null;
  deadLetterCount: string | number | null;
  oldestActiveJobCreatedAt: Date | string | null;
  asOf: Date | string;
}

export interface OutboxJobsPage extends PageResult<OutboxJobSummary> {
  pageLimitReached: boolean;
}

@Injectable()
export class OutboxQueryService {
  constructor(
    @InjectRepository(OutboxJobEntity)
    private readonly jobs: Repository<OutboxJobEntity>,
    @InjectRepository(OutboxJobAttemptEntity)
    private readonly attempts: Repository<OutboxJobAttemptEntity>,
  ) {}

  async findJobAttempts(jobId: string): Promise<OutboxJobAttemptSummary[]> {
    const job = await this.jobs.findOne({
      select: { id: true },
      where: { id: jobId },
    });
    if (!job) {
      throw new NotFoundException(`Outbox job '${jobId}' was not found.`);
    }

    const attempts = await this.attempts.find({
      select: {
        attemptNumber: true,
        status: true,
        startedAt: true,
        finishedAt: true,
        errorSanitized: true,
      },
      where: { jobId },
      order: { attemptNumber: 'ASC' },
    });

    return attempts.map(toOutboxJobAttemptSummary);
  }

  async findJobDetail(jobId: string): Promise<OutboxJobDetail> {
    const job = await this.jobs.findOne({
      select: {
        id: true,
        jobType: true,
        aggregateType: true,
        aggregateId: true,
        correlationId: true,
        payloadVersion: true,
        status: true,
        attemptCount: true,
        nextAttemptAt: true,
        leaseExpiresAt: true,
        lastErrorSanitized: true,
        createdAt: true,
        updatedAt: true,
        processedAt: true,
        payload: true,
      },
      where: { id: jobId },
    });
    if (!job) {
      throw new NotFoundException(`Outbox job '${jobId}' was not found.`);
    }

    return toOutboxJobDetail(
      job,
      projectOutboxPayload(
        job.jobType,
        job.payloadVersion,
        job.aggregateType,
        job.aggregateId,
        job.payload,
      ),
    );
  }

  async getPanelMetrics(): Promise<OutboxPanelMetrics> {
    const row = await this.jobs
      .createQueryBuilder('job')
      .select(
        'COUNT(*) FILTER (WHERE job.status = :pendingStatus)',
        'pendingCount',
      )
      .addSelect(
        'COUNT(*) FILTER (WHERE job.status = :retryScheduledStatus)',
        'retryScheduledCount',
      )
      .addSelect(
        '(SELECT COUNT(*) FROM "integration"."outbox_job_attempts" AS attempt WHERE attempt."status" = :retryScheduledAttemptStatus)',
        'retryAttemptCount',
      )
      .addSelect(
        'COUNT(*) FILTER (WHERE job.status = :deadLetterStatus)',
        'deadLetterCount',
      )
      .addSelect(
        'MIN(job.createdAt) FILTER (WHERE job.status IN (:...activeStatuses))',
        'oldestActiveJobCreatedAt',
      )
      .addSelect('CURRENT_TIMESTAMP', 'asOf')
      .setParameters({
        pendingStatus: 'PENDING',
        retryScheduledStatus: 'RETRY_SCHEDULED',
        retryScheduledAttemptStatus: 'RETRY_SCHEDULED',
        deadLetterStatus: 'DEAD_LETTER',
        activeStatuses: ['PENDING', 'PROCESSING', 'RETRY_SCHEDULED'],
      })
      .getRawOne<OutboxPanelMetricsRow>();

    if (!row) {
      throw new Error('Could not load Outbox panel metrics.');
    }

    return {
      pendingCount: parseCount(row.pendingCount),
      retryScheduledCount: parseCount(row.retryScheduledCount),
      retryAttemptCount: parseCount(row.retryAttemptCount),
      deadLetterCount: parseCount(row.deadLetterCount),
      oldestActiveJobCreatedAt: parseNullableDate(row.oldestActiveJobCreatedAt),
      asOf: parseDate(row.asOf),
    };
  }

  async findJobs(options: FindOutboxJobsOptions): Promise<OutboxJobsPage> {
    validatePositiveInteger(options.page, 'page');
    validatePositiveInteger(options.pageSize, 'page size');
    if (options.pageSize > MAX_PAGE_SIZE) {
      throw new BadRequestException(
        `Outbox page size cannot exceed ${MAX_PAGE_SIZE}.`,
      );
    }
    const offset = (options.page - 1) * options.pageSize;
    if (!Number.isSafeInteger(offset) || offset > MAX_QUERY_OFFSET) {
      throw new BadRequestException(
        `Outbox query offset cannot exceed ${MAX_QUERY_OFFSET}; refine the filters.`,
      );
    }

    const where: FindOptionsWhere<OutboxJobEntity> = {};
    if (options.status) where.status = options.status;
    const jobType = options.jobType?.trim();
    if (jobType) where.jobType = jobType;
    const aggregateId = options.aggregateId?.trim();
    if (aggregateId) where.aggregateId = aggregateId;

    const createdFrom = parseTimestamp(options.createdFrom, 'createdFrom');
    const createdBefore = parseTimestamp(
      options.createdBefore,
      'createdBefore',
    );
    if (
      createdFrom &&
      createdBefore &&
      createdFrom.getTime() >= createdBefore.getTime()
    ) {
      throw new BadRequestException(
        'Outbox createdFrom must be earlier than createdBefore.',
      );
    }

    if (createdFrom || createdBefore) {
      const range: FindOperator<Date>[] = [];
      if (createdFrom) range.push(MoreThanOrEqual(createdFrom));
      if (createdBefore) range.push(LessThan(createdBefore));
      where.createdAt = range.length === 1 ? range[0] : And(...range);
    }

    const [jobs, totalItems] = await this.jobs.findAndCount({
      select: {
        id: true,
        jobType: true,
        aggregateType: true,
        aggregateId: true,
        correlationId: true,
        status: true,
        attemptCount: true,
        nextAttemptAt: true,
        lastErrorSanitized: true,
        createdAt: true,
        updatedAt: true,
        processedAt: true,
      },
      where,
      order: { createdAt: 'DESC', id: 'DESC' },
      skip: offset,
      take: options.pageSize,
    });

    const availablePages = Math.max(
      1,
      Math.ceil(totalItems / options.pageSize),
    );
    const maximumPages = Math.floor(MAX_QUERY_OFFSET / options.pageSize) + 1;

    return {
      items: jobs.map(toOutboxJobSummary),
      page: options.page,
      pageSize: options.pageSize,
      totalItems,
      totalPages: Math.min(availablePages, maximumPages),
      pageLimitReached: availablePages > maximumPages,
    };
  }
}

function toOutboxJobSummary(job: OutboxJobEntity): OutboxJobSummary {
  return {
    id: job.id,
    jobType: job.jobType,
    aggregateType: job.aggregateType,
    aggregateId: job.aggregateId,
    correlationId: job.correlationId,
    status: job.status,
    attemptCount: job.attemptCount,
    nextAttemptAt: job.nextAttemptAt,
    lastErrorSanitized: job.lastErrorSanitized,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
    processedAt: job.processedAt,
  };
}

function toOutboxJobDetail(
  job: OutboxJobEntity,
  payload: SafeOutboxPayload | null,
): OutboxJobDetail {
  const detail: OutboxJobDetail = {
    ...toOutboxJobSummary(job),
    payloadVersion: job.payloadVersion,
    leaseExpiresAt: job.leaseExpiresAt,
  };
  return payload ? { ...detail, payload } : detail;
}

function toOutboxJobAttemptSummary(
  attempt: OutboxJobAttemptEntity,
): OutboxJobAttemptSummary {
  return {
    attemptNumber: attempt.attemptNumber,
    status: attempt.status,
    startedAt: attempt.startedAt,
    finishedAt: attempt.finishedAt,
    errorSanitized: attempt.errorSanitized,
  };
}

function parseCount(value: string | number | null): number {
  const count = Number(value ?? 0);
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new Error('Outbox panel returned an invalid status count.');
  }
  return count;
}

function parseNullableDate(value: Date | string | null): Date | null {
  return value === null ? null : parseDate(value);
}

function parseDate(value: Date | string): Date {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error('Outbox panel returned an invalid timestamp.');
  }
  return date;
}

function parseTimestamp(
  value: string | undefined,
  name: 'createdFrom' | 'createdBefore',
): Date | undefined {
  if (value === undefined || value.trim() === '') return undefined;
  if (!/(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) {
    throw new BadRequestException(
      `Outbox ${name} must include a timezone offset.`,
    );
  }

  const timestamp = new Date(value);
  if (Number.isNaN(timestamp.getTime())) {
    throw new BadRequestException(`Outbox ${name} must be a valid timestamp.`);
  }
  return timestamp;
}

function validatePositiveInteger(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new BadRequestException(
      `Outbox ${name} must be a positive safe integer.`,
    );
  }
}
