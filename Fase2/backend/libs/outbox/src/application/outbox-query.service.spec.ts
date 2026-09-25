import { describe, expect, it, vi } from 'vitest';
import type { Repository } from 'typeorm';
import { OutboxQueryService } from './outbox-query.service.js';
import { OutboxJobEntity } from '../infrastructure/persistence/outbox-job.entity.js';
import { OutboxJobAttemptEntity } from '../infrastructure/persistence/outbox-job-attempt.entity.js';

describe('OutboxQueryService', () => {
  const job = {
    id: '1a0f4d41-48c5-4b69-9842-3f336ef2240a',
    jobType: 'PAYMENT_CAPTURE_REQUESTED',
    aggregateType: 'payment',
    aggregateId: 'payment-123',
    correlationId: 'correlation-123',
    status: 'RETRY_SCHEDULED' as const,
    attemptCount: 2,
    nextAttemptAt: new Date('2026-09-20T10:00:00.000Z'),
    lastErrorSanitized: 'PROVIDER_TIMEOUT',
    createdAt: new Date('2026-09-20T09:00:00.000Z'),
    updatedAt: new Date('2026-09-20T09:30:00.000Z'),
    processedAt: null,
  } as OutboxJobEntity;

  it('uses a selected ORM page and maps only the technical summary fields', async () => {
    const findAndCount = vi.fn().mockResolvedValue([[job], 1]);
    const repository = {
      findAndCount,
    } as unknown as Repository<OutboxJobEntity>;
    const attemptRepository = {
      find: vi.fn(),
    } as unknown as Repository<OutboxJobAttemptEntity>;
    const service = new OutboxQueryService(repository, attemptRepository);

    await expect(
      service.findJobs({
        page: 2,
        pageSize: 25,
        status: 'RETRY_SCHEDULED',
        jobType: ' PAYMENT_CAPTURE_REQUESTED ',
        aggregateId: ' payment-123 ',
      }),
    ).resolves.toEqual({
      items: [job],
      page: 2,
      pageSize: 25,
      totalItems: 1,
      totalPages: 1,
      pageLimitReached: false,
    });

    expect(findAndCount).toHaveBeenCalledWith({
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
      where: {
        status: 'RETRY_SCHEDULED',
        jobType: 'PAYMENT_CAPTURE_REQUESTED',
        aggregateId: 'payment-123',
      },
      order: { createdAt: 'DESC', id: 'DESC' },
      skip: 25,
      take: 25,
    });

    const summary = (await service.findJobs({ page: 1, pageSize: 1 })).items[0];
    expect(summary).not.toHaveProperty('payload');
    expect(summary).not.toHaveProperty('deduplicationKey');
    expect(summary).not.toHaveProperty('leaseToken');
  });

  it('rejects invalid pagination before querying PostgreSQL', async () => {
    const findAndCount = vi.fn();
    const service = new OutboxQueryService(
      {
        findAndCount,
      } as unknown as Repository<OutboxJobEntity>,
      {
        find: vi.fn(),
      } as unknown as Repository<OutboxJobAttemptEntity>,
    );

    await expect(service.findJobs({ page: 0, pageSize: 20 })).rejects.toThrow(
      'Outbox page must be a positive safe integer.',
    );
    await expect(
      service.findJobs({ page: 1002, pageSize: 100 }),
    ).rejects.toThrow(
      'Outbox query offset cannot exceed 100000; refine the filters.',
    );
    expect(findAndCount).not.toHaveBeenCalled();
  });

  it('applies inclusive/exclusive timestamp bounds alongside existing filters', async () => {
    const findAndCount = vi.fn().mockResolvedValue([[job], 1]);
    const service = new OutboxQueryService(
      { findAndCount } as unknown as Repository<OutboxJobEntity>,
      { find: vi.fn() } as unknown as Repository<OutboxJobAttemptEntity>,
    );
    const createdFrom = '2026-09-20T00:00:00-06:00';
    const createdBefore = '2026-09-21T06:00:00.000Z';

    await service.findJobs({
      page: 1,
      pageSize: 20,
      status: 'RETRY_SCHEDULED',
      createdFrom,
      createdBefore,
    });

    const options = findAndCount.mock.calls[0]?.[0];
    const range = options?.where?.createdAt as unknown as {
      _type: string;
      _value: Array<{ _type: string; _value: Date }>;
    };
    expect(range._type).toBe('and');
    expect(range._value).toHaveLength(2);
    expect(range._value[0]).toMatchObject({
      _type: 'moreThanOrEqual',
      _value: new Date(createdFrom),
    });
    expect(range._value[1]).toMatchObject({
      _type: 'lessThan',
      _value: new Date(createdBefore),
    });
    expect(options?.where?.status).toBe('RETRY_SCHEDULED');
  });

  it('rejects missing-offset and inverted timestamp ranges before querying PostgreSQL', async () => {
    const findAndCount = vi.fn();
    const service = new OutboxQueryService(
      { findAndCount } as unknown as Repository<OutboxJobEntity>,
      { find: vi.fn() } as unknown as Repository<OutboxJobAttemptEntity>,
    );

    await expect(
      service.findJobs({
        page: 1,
        pageSize: 20,
        createdFrom: '2026-09-20T00:00:00',
      }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      service.findJobs({
        page: 1,
        pageSize: 20,
        createdFrom: '2026-09-21T00:00:00Z',
        createdBefore: '2026-09-20T00:00:00Z',
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(findAndCount).not.toHaveBeenCalled();
  });

  it('caps deep pagination and signals that filters are needed', async () => {
    const service = new OutboxQueryService(
      {
        findAndCount: vi.fn().mockResolvedValue([[], 200_000]),
      } as unknown as Repository<OutboxJobEntity>,
      {
        find: vi.fn(),
      } as unknown as Repository<OutboxJobAttemptEntity>,
    );

    await expect(
      service.findJobs({ page: 1, pageSize: 100 }),
    ).resolves.toMatchObject({
      totalItems: 200_000,
      totalPages: 1_001,
      pageLimitReached: true,
    });
  });

  it('returns chronological safe attempt history for an existing job', async () => {
    const jobId = job.id;
    const findOne = vi.fn().mockResolvedValue({ id: jobId });
    const attempt = {
      id: 'attempt-id',
      jobId,
      attemptNumber: 1,
      status: 'RETRY_SCHEDULED' as const,
      startedAt: new Date('2026-09-20T09:10:00.000Z'),
      finishedAt: new Date('2026-09-20T09:10:02.000Z'),
      errorSanitized: 'PROVIDER_TIMEOUT',
    } as OutboxJobAttemptEntity;
    const find = vi.fn().mockResolvedValue([attempt]);
    const service = new OutboxQueryService(
      { findOne } as unknown as Repository<OutboxJobEntity>,
      { find } as unknown as Repository<OutboxJobAttemptEntity>,
    );

    await expect(service.findJobAttempts(jobId)).resolves.toEqual([
      {
        attemptNumber: 1,
        status: 'RETRY_SCHEDULED',
        startedAt: attempt.startedAt,
        finishedAt: attempt.finishedAt,
        errorSanitized: 'PROVIDER_TIMEOUT',
      },
    ]);
    expect(findOne).toHaveBeenCalledWith({
      select: { id: true },
      where: { id: jobId },
    });
    expect(find).toHaveBeenCalledWith({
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
  });

  it('returns an empty history for a job that has not been attempted', async () => {
    const find = vi.fn().mockResolvedValue([]);
    const service = new OutboxQueryService(
      {
        findOne: vi.fn().mockResolvedValue({ id: job.id }),
      } as unknown as Repository<OutboxJobEntity>,
      { find } as unknown as Repository<OutboxJobAttemptEntity>,
    );

    await expect(service.findJobAttempts(job.id)).resolves.toEqual([]);
  });

  it('returns not found when the job does not exist', async () => {
    const find = vi.fn();
    const service = new OutboxQueryService(
      {
        findOne: vi.fn().mockResolvedValue(null),
      } as unknown as Repository<OutboxJobEntity>,
      { find } as unknown as Repository<OutboxJobAttemptEntity>,
    );

    await expect(service.findJobAttempts(job.id)).rejects.toMatchObject({
      status: 404,
    });
    expect(find).not.toHaveBeenCalled();
  });

  it('returns only safe detail metadata and the lease expiry timestamp', async () => {
    const leaseExpiresAt = new Date('2026-09-20T10:01:00.000Z');
    const detailJob = {
      ...job,
      status: 'PROCESSING' as const,
      payloadVersion: 2,
      leaseExpiresAt,
      payload: { authorization: 'do-not-expose' },
      deduplicationKey: 'do-not-expose',
      leaseToken: 'do-not-expose',
    } as OutboxJobEntity;
    const findOne = vi.fn().mockResolvedValue(detailJob);
    const service = new OutboxQueryService(
      { findOne } as unknown as Repository<OutboxJobEntity>,
      { find: vi.fn() } as unknown as Repository<OutboxJobAttemptEntity>,
    );

    await expect(service.findJobDetail(job.id)).resolves.toEqual({
      id: job.id,
      jobType: job.jobType,
      aggregateType: job.aggregateType,
      aggregateId: job.aggregateId,
      correlationId: job.correlationId,
      status: 'PROCESSING',
      attemptCount: job.attemptCount,
      nextAttemptAt: job.nextAttemptAt,
      lastErrorSanitized: job.lastErrorSanitized,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
      processedAt: job.processedAt,
      payloadVersion: 2,
      leaseExpiresAt,
    });
    expect(findOne).toHaveBeenCalledWith({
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
      where: { id: job.id },
    });
  });

  it('returns only the approved projection for a known notification payload', async () => {
    const orderId = '5b4680e3-4f17-4c19-a6c0-701f4f16d2be';
    const payload = {
      statusHistoryId: '0279ae1c-83ad-4ad0-b028-ddd7f5601a23',
      orderId,
      userId: 'd7733740-cd96-492d-90f2-c5071fc773c5',
      orderNumber: 'ORD-20260920-1234',
      previousStatus: 'PENDING_PAYMENT',
      newStatus: 'PAID',
    };
    const detailJob = {
      ...job,
      jobType: 'notifications.order-status.v1',
      aggregateType: 'ORDER',
      aggregateId: orderId,
      payloadVersion: 1,
      payload,
      leaseExpiresAt: null,
    } as OutboxJobEntity;
    const findOne = vi.fn().mockResolvedValue(detailJob);
    const service = new OutboxQueryService(
      { findOne } as unknown as Repository<OutboxJobEntity>,
      { find: vi.fn() } as unknown as Repository<OutboxJobAttemptEntity>,
    );

    const result = await service.findJobDetail(job.id);

    expect(result.payload).toEqual({
      statusHistoryId: payload.statusHistoryId,
      orderId,
      orderNumber: payload.orderNumber,
      previousStatus: 'PENDING_PAYMENT',
      newStatus: 'PAID',
    });
    expect(result.payload).not.toHaveProperty('userId');
    expect(result.payload).not.toHaveProperty('authorization');
  });

  it('returns not found when loading detail for an unknown job', async () => {
    const findOne = vi.fn().mockResolvedValue(null);
    const service = new OutboxQueryService(
      { findOne } as unknown as Repository<OutboxJobEntity>,
      { find: vi.fn() } as unknown as Repository<OutboxJobAttemptEntity>,
    );

    await expect(service.findJobDetail(job.id)).rejects.toMatchObject({
      status: 404,
    });
  });

  it('aggregates panel counters and oldest active job in one ORM query', async () => {
    const asOf = new Date('2026-09-20T12:00:00.000Z');
    const oldestActiveJobCreatedAt = new Date('2026-09-20T10:00:00.000Z');
    const queryBuilder = {
      select: vi.fn().mockReturnThis(),
      addSelect: vi.fn().mockReturnThis(),
      setParameters: vi.fn().mockReturnThis(),
      getRawOne: vi.fn().mockResolvedValue({
        pendingCount: '3',
        retryScheduledCount: '2',
        retryAttemptCount: '4',
        deadLetterCount: '1',
        oldestActiveJobCreatedAt,
        asOf,
      }),
    };
    const createQueryBuilder = vi.fn().mockReturnValue(queryBuilder);
    const service = new OutboxQueryService(
      { createQueryBuilder } as unknown as Repository<OutboxJobEntity>,
      { find: vi.fn() } as unknown as Repository<OutboxJobAttemptEntity>,
    );

    await expect(service.getPanelMetrics()).resolves.toEqual({
      pendingCount: 3,
      retryScheduledCount: 2,
      retryAttemptCount: 4,
      deadLetterCount: 1,
      oldestActiveJobCreatedAt,
      asOf,
    });
    expect(createQueryBuilder).toHaveBeenCalledWith('job');
    expect(queryBuilder.getRawOne).toHaveBeenCalledOnce();
    expect(queryBuilder.setParameters).toHaveBeenCalledWith({
      pendingStatus: 'PENDING',
      retryScheduledStatus: 'RETRY_SCHEDULED',
      retryScheduledAttemptStatus: 'RETRY_SCHEDULED',
      deadLetterStatus: 'DEAD_LETTER',
      activeStatuses: ['PENDING', 'PROCESSING', 'RETRY_SCHEDULED'],
    });
  });

  it('represents an empty active backlog without an oldest job', async () => {
    const asOf = new Date('2026-09-20T12:00:00.000Z');
    const queryBuilder = {
      select: vi.fn().mockReturnThis(),
      addSelect: vi.fn().mockReturnThis(),
      setParameters: vi.fn().mockReturnThis(),
      getRawOne: vi.fn().mockResolvedValue({
        pendingCount: '0',
        retryScheduledCount: '0',
        retryAttemptCount: '0',
        deadLetterCount: '0',
        oldestActiveJobCreatedAt: null,
        asOf: asOf.toISOString(),
      }),
    };
    const service = new OutboxQueryService(
      {
        createQueryBuilder: vi.fn().mockReturnValue(queryBuilder),
      } as unknown as Repository<OutboxJobEntity>,
      { find: vi.fn() } as unknown as Repository<OutboxJobAttemptEntity>,
    );

    await expect(service.getPanelMetrics()).resolves.toEqual({
      pendingCount: 0,
      retryScheduledCount: 0,
      retryAttemptCount: 0,
      deadLetterCount: 0,
      oldestActiveJobCreatedAt: null,
      asOf,
    });
  });
});
