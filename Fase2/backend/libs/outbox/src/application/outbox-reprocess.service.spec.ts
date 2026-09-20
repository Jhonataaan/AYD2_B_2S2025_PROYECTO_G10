import { ConflictException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import { OutboxReprocessService } from './outbox-reprocess.service.js';
import { OutboxJobEntity } from '../infrastructure/persistence/outbox-job.entity.js';
import { OutboxJobReprocessEntity } from '../infrastructure/persistence/outbox-job-reprocess.entity.js';

describe('OutboxReprocessService', () => {
  const jobId = '1a0f4d41-48c5-4b69-9842-3f336ef2240a';
  const idempotencyKey = '40ab058a-a92f-4b1a-ad18-fab2d397a2c8';
  const requestedBy = '0ea7c8ed-0825-45a0-bdab-46f4e4d94e40';
  const requestedAt = new Date('2026-09-20T10:00:00.000Z');

  function makeHarness({
    existingRequests = [],
    affected = 1,
    job = null,
  }: {
    existingRequests?: Array<{
      id: string;
      requestedAt: Date;
    } | null>;
    affected?: number;
    job?: { id: string; status: string } | null;
  } = {}) {
    const findOne = vi.fn();
    for (const request of existingRequests) {
      findOne.mockResolvedValueOnce(request);
    }
    if (existingRequests.length === 0) {
      findOne.mockResolvedValue(null);
    }

    const create = vi.fn((input) => input);
    const save = vi.fn().mockResolvedValue({
      id: '7b577b6d-1aa8-4bd3-95fc-12e1514cebe9',
      requestedAt,
    });
    const reprocessRepository = { findOne, create, save };

    const execute = vi
      .fn()
      .mockResolvedValue({ affected, raw: [{ id: jobId }] });
    const queryBuilder = {
      update: vi.fn().mockReturnThis(),
      set: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      returning: vi.fn().mockReturnThis(),
      execute,
    };
    const findJob = vi.fn().mockResolvedValue(job);
    const jobRepository = {
      createQueryBuilder: vi.fn().mockReturnValue(queryBuilder),
      findOne: findJob,
    };

    const manager = {
      getRepository: vi.fn((entity: unknown) =>
        entity === OutboxJobReprocessEntity
          ? reprocessRepository
          : jobRepository,
      ),
    };
    const transaction = vi.fn(async (operation) => operation(manager));
    const service = new OutboxReprocessService({
      transaction,
    } as unknown as DataSource);

    return {
      service,
      transaction,
      manager,
      queryBuilder,
      execute,
      findOne,
      create,
      save,
      findJob,
    };
  }

  it('atomically requeues a dead letter and records an idempotent audit request', async () => {
    const harness = makeHarness();

    await expect(
      harness.service.reprocessDeadLetter(jobId, idempotencyKey, requestedBy),
    ).resolves.toEqual({
      jobId,
      requestId: '7b577b6d-1aa8-4bd3-95fc-12e1514cebe9',
      requestedAt,
    });

    expect(harness.transaction).toHaveBeenCalledOnce();
    expect(harness.queryBuilder.update).toHaveBeenCalledWith(OutboxJobEntity);
    expect(harness.queryBuilder.where).toHaveBeenCalledWith(
      '"id" = :jobId AND "status" = :deadLetter',
      { jobId, deadLetter: 'DEAD_LETTER' },
    );
    expect(harness.queryBuilder.returning).toHaveBeenCalledWith(['id']);
    const update = harness.queryBuilder.set.mock.calls[0]?.[0];
    expect(update).toMatchObject({
      status: 'PENDING',
      attemptsInCycle: 0,
      leaseToken: null,
      leaseExpiresAt: null,
      processedAt: null,
    });
    expect(update.attemptCount).toBeUndefined();
    expect(update.nextAttemptAt()).toBe('clock_timestamp()');
    expect(harness.create).toHaveBeenCalledWith({
      jobId,
      idempotencyKey,
      requestedBy,
    });
  });

  it('returns the existing receipt without requeueing a repeated idempotency key', async () => {
    const harness = makeHarness({
      existingRequests: [{ id: 'previous-request', requestedAt }],
    });

    await expect(
      harness.service.reprocessDeadLetter(jobId, idempotencyKey, requestedBy),
    ).resolves.toEqual({
      jobId,
      requestId: 'previous-request',
      requestedAt,
    });

    expect(harness.queryBuilder.execute).not.toHaveBeenCalled();
    expect(harness.save).not.toHaveBeenCalled();
  });

  it('returns the prior receipt when the same key loses a concurrent transition race', async () => {
    const harness = makeHarness({
      existingRequests: [null, { id: 'raced-request', requestedAt }],
      affected: 0,
    });

    await expect(
      harness.service.reprocessDeadLetter(jobId, idempotencyKey, requestedBy),
    ).resolves.toEqual({
      jobId,
      requestId: 'raced-request',
      requestedAt,
    });

    expect(harness.findJob).not.toHaveBeenCalled();
  });

  it('rejects a job that is not dead letter', async () => {
    const harness = makeHarness({
      existingRequests: [null, null],
      affected: 0,
      job: { id: jobId, status: 'PROCESSING' },
    });

    await expect(
      harness.service.reprocessDeadLetter(jobId, idempotencyKey, requestedBy),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(harness.save).not.toHaveBeenCalled();
  });

  it('returns not found for an unknown job', async () => {
    const harness = makeHarness({
      existingRequests: [null, null],
      affected: 0,
    });

    await expect(
      harness.service.reprocessDeadLetter(jobId, idempotencyKey, requestedBy),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
