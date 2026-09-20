import { BadRequestException } from '@nestjs/common';
import type { AuthUserContext } from '@sgo/contracts';
import { describe, expect, it, vi } from 'vitest';
import { OutboxQueryService } from '@sgo/outbox';
import { OutboxAdminController } from './outbox-admin.controller.js';
import { OutboxJobsQueryDto } from './outbox-jobs-query.dto.js';

describe('OutboxAdminController reprocess endpoint', () => {
  const jobId = '1a0f4d41-48c5-4b69-9842-3f336ef2240a';
  const idempotencyKey = '40ab058a-a92f-4b1a-ad18-fab2d397a2c8';
  const user = {
    id: '0ea7c8ed-0825-45a0-bdab-46f4e4d94e40',
  } as AuthUserContext;

  function makeController() {
    const reprocessDeadLetter = vi.fn().mockResolvedValue({
      jobId,
      requestId: '7b577b6d-1aa8-4bd3-95fc-12e1514cebe9',
      requestedAt: new Date('2026-09-20T10:00:00.000Z'),
    });
    const controller = new OutboxAdminController(
      {} as OutboxQueryService,
      { reprocessDeadLetter } as never,
    );
    return { controller, reprocessDeadLetter };
  }

  it.each([
    undefined,
    '',
    'not-a-uuid',
    '40ab058a-a92f-1b1a-ad18-fab2d397a2c8',
  ])('rejects an invalid Idempotency-Key header (%s)', (key) => {
    const { controller, reprocessDeadLetter } = makeController();

    expect(() => controller.reprocessJob(jobId, key, user)).toThrow(
      BadRequestException,
    );
    expect(reprocessDeadLetter).not.toHaveBeenCalled();
  });

  it('forwards the normalized key and authenticated actor to the service', async () => {
    const { controller, reprocessDeadLetter } = makeController();

    await expect(
      controller.reprocessJob(jobId, ` ${idempotencyKey} `, user),
    ).resolves.toMatchObject({ jobId });

    expect(reprocessDeadLetter).toHaveBeenCalledWith(
      jobId,
      idempotencyKey,
      user.id,
    );
  });
});

describe('OutboxAdminController list date filters', () => {
  it('forwards the temporal bounds to the query service', () => {
    const findJobs = vi.fn().mockResolvedValue({ items: [] });
    const controller = new OutboxAdminController(
      { findJobs } as unknown as OutboxQueryService,
      {} as never,
    );
    const query = {
      page: 2,
      pageSize: 10,
      createdFrom: '2026-09-20T00:00:00-06:00',
      createdBefore: '2026-09-21T06:00:00.000Z',
    } as OutboxJobsQueryDto;

    controller.listJobs(query);

    expect(findJobs.mock.calls[0]?.[0]).toMatchObject({
      page: 2,
      pageSize: 10,
      createdFrom: query.createdFrom,
      createdBefore: query.createdBefore,
    });
  });
});
