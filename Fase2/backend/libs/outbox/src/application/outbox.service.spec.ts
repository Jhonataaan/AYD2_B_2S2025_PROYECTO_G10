import type { EntityManager } from 'typeorm';
import { OutboxService } from './outbox.service.js';

describe('OutboxService', () => {
  const service = new OutboxService();
  const job = {
    jobType: 'test.job',
    aggregateType: 'TEST_AGGREGATE',
    aggregateId: 'aggregate-123',
    payloadVersion: 1,
    payload: { value: 'sample' },
    deduplicationKey: 'test-job-aggregate-123',
    correlationId: 'correlation-456',
  };

  it('writes through the active business transaction manager and returns the job ID', async () => {
    const query = vi.fn().mockResolvedValue([{ id: 'job-789' }]);
    const transactionManager = {
      queryRunner: { isTransactionActive: true },
      query,
    } as unknown as EntityManager;

    await expect(service.enqueue(transactionManager, job)).resolves.toBe(
      'job-789',
    );

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO "integration"."outbox_jobs"'),
      [
        job.jobType,
        job.aggregateType,
        job.aggregateId,
        job.payloadVersion,
        JSON.stringify(job.payload),
        job.deduplicationKey,
        job.correlationId,
      ],
    );
  });

  it('stores a canonical job type matching the registered handler name', async () => {
    const query = vi.fn().mockResolvedValue([{ id: 'job-789' }]);
    const transactionManager = {
      queryRunner: { isTransactionActive: true },
      query,
    } as unknown as EntityManager;

    await service.enqueue(transactionManager, {
      ...job,
      jobType: ' test.job ',
    });

    expect(query.mock.calls[0]?.[1]?.[0]).toBe('test.job');
  });

  it('rejects a blank or oversized job type before writing', async () => {
    const query = vi.fn();
    const transactionManager = {
      queryRunner: { isTransactionActive: true },
      query,
    } as unknown as EntityManager;

    await expect(
      service.enqueue(transactionManager, { ...job, jobType: '   ' }),
    ).rejects.toThrow('Outbox job type must contain 1 to 160 characters.');
    await expect(
      service.enqueue(transactionManager, { ...job, jobType: 'j'.repeat(161) }),
    ).rejects.toThrow('Outbox job type must contain 1 to 160 characters.');
    expect(query).not.toHaveBeenCalled();
  });

  it('refuses to enqueue outside an active transaction', async () => {
    const query = vi.fn();
    const transactionManager = {
      queryRunner: { isTransactionActive: false },
      query,
    } as unknown as EntityManager;

    await expect(service.enqueue(transactionManager, job)).rejects.toThrow(
      'Outbox jobs must be enqueued with an active business transaction.',
    );
    expect(query).not.toHaveBeenCalled();
  });

  it('returns the existing ID for a duplicate key with an identical job', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: 'job-789', matches: true }]);
    const transactionManager = {
      queryRunner: { isTransactionActive: true },
      query,
    } as unknown as EntityManager;

    await expect(service.enqueue(transactionManager, job)).resolves.toBe(
      'job-789',
    );
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[0]?.[0]).toContain('ON CONFLICT');
    expect(query.mock.calls[1]?.[0]).toContain(
      'FROM "integration"."outbox_jobs"',
    );
  });

  it('rejects a duplicate key when the job payload differs', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: 'job-789', matches: false }]);
    const transactionManager = {
      queryRunner: { isTransactionActive: true },
      query,
    } as unknown as EntityManager;

    await expect(service.enqueue(transactionManager, job)).rejects.toThrow(
      'Outbox job deduplication key was reused with a different payload.',
    );
  });

  it('validates payload version before writing', async () => {
    const query = vi.fn();
    const transactionManager = {
      queryRunner: { isTransactionActive: true },
      query,
    } as unknown as EntityManager;

    await expect(
      service.enqueue(transactionManager, { ...job, payloadVersion: 0 }),
    ).rejects.toThrow(
      'Outbox job payload version must be a positive SMALLINT.',
    );
    expect(query).not.toHaveBeenCalled();
  });

  it('rejects a duplicate key reused for a different payload version', async () => {
    const query = vi
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: 'job-789', matches: false }]);
    const transactionManager = {
      queryRunner: { isTransactionActive: true },
      query,
    } as unknown as EntityManager;

    await expect(
      service.enqueue(transactionManager, { ...job, payloadVersion: 2 }),
    ).rejects.toThrow(
      'Outbox job deduplication key was reused with a different payload.',
    );
  });

  it('rejects an empty deduplication key before writing', async () => {
    const query = vi.fn();
    const transactionManager = {
      queryRunner: { isTransactionActive: true },
      query,
    } as unknown as EntityManager;

    await expect(
      service.enqueue(transactionManager, { ...job, deduplicationKey: '  ' }),
    ).rejects.toThrow(
      'Outbox job deduplication key must contain 1 to 200 characters.',
    );
    expect(query).not.toHaveBeenCalled();
  });
});
