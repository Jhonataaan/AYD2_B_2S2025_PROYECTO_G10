import type { DataSource, EntityManager } from 'typeorm';
import { OutboxJobError } from '../../domain/outbox-job.error.js';
import { OutboxWorkerStore } from './outbox-worker.store.js';

describe('OutboxWorkerStore', () => {
  const claimedRow = {
    id: 'job-123',
    job_type: 'test.job',
    aggregate_type: 'TEST_AGGREGATE',
    aggregate_id: 'aggregate-123',
    payload_version: 1,
    payload: { value: 'sample' },
    deduplication_key: 'test-job-aggregate-123',
    correlation_id: 'correlation-456',
    attempt_count: 1,
    attempts_in_cycle: 1,
    lease_token: 'lease-456',
    lease_expires_at: new Date('2026-09-20T12:00:00Z'),
    previous_status: 'PENDING',
  };

  function makeStore(responses: unknown[]) {
    const query = vi.fn().mockImplementation(async (sql: string) => {
      const rows = responses.shift() ?? [];

      // Simula el formato de respuesta UPDATE de PostgresQueryRunner en TypeORM 1.1.1.
      return /\bUPDATE\b/i.test(sql)
        ? [rows, Array.isArray(rows) ? rows.length : 0]
        : rows;
    });
    const manager = { query } as unknown as EntityManager;
    const transaction = vi.fn(
      async (callback: (manager: EntityManager) => Promise<unknown>) =>
        callback(manager),
    );
    const dataSource = { transaction } as unknown as DataSource;
    return { store: new OutboxWorkerStore(dataSource), query, transaction };
  }

  it('claims due work and records a processing attempt in one transaction', async () => {
    const { store, query, transaction } = makeStore([
      [],
      [],
      [{ ...claimedRow, attempt_count: 8 }],
      [{ id: 'attempt-123' }],
    ]);

    await expect(
      store.claimBatch({
        batchSize: 5,
        leaseDurationMs: 30_000,
        maxAttempts: 5,
        jobTypes: ['test.job'],
      }),
    ).resolves.toEqual([
      {
        id: claimedRow.id,
        jobType: claimedRow.job_type,
        aggregateType: claimedRow.aggregate_type,
        aggregateId: claimedRow.aggregate_id,
        payloadVersion: claimedRow.payload_version,
        payload: claimedRow.payload,
        deduplicationKey: claimedRow.deduplication_key,
        correlationId: claimedRow.correlation_id,
        attemptCount: 8,
        attemptsInCycle: claimedRow.attempts_in_cycle,
        leaseToken: claimedRow.lease_token,
        leaseExpiresAt: claimedRow.lease_expires_at,
      },
    ]);

    expect(transaction).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledTimes(4);
    expect(query.mock.calls[2]?.[0]).toContain('FOR UPDATE SKIP LOCKED');
    expect(query.mock.calls[2]?.[0]).toContain("'RETRY_SCHEDULED'");
    expect(query.mock.calls[2]?.[0]).toContain('gen_random_uuid()');
    expect(query.mock.calls[2]?.[0]).toContain(
      '"attempt_count" = job."attempt_count" + 1',
    );
    expect(query.mock.calls[2]?.[0]).toContain(
      '"attempts_in_cycle" = job."attempts_in_cycle" + 1',
    );
    expect(query.mock.calls[0]?.[0]).toContain('"job_type" = ANY($3::text[])');
    expect(query.mock.calls[1]?.[0]).toContain('"job_type" = ANY($3::text[])');
    expect(query.mock.calls[2]?.[0]).toContain('"job_type" = ANY($4::text[])');
    expect(query.mock.calls[0]?.[1]).toEqual([5, 5, ['test.job']]);
    expect(query.mock.calls[1]?.[1]).toEqual([5, 5, ['test.job']]);
    expect(query.mock.calls[2]?.[1]).toEqual([5, 30_000, 5, ['test.job']]);
    expect(query.mock.calls[3]?.[0]).toContain(
      'INSERT INTO "integration"."outbox_job_attempts"',
    );
    expect(query.mock.calls[3]?.[1]).toEqual([[claimedRow.id], [8]]);
  });

  it('closes the previous attempt before reclaiming an expired lease', async () => {
    const { store, query } = makeStore([
      [],
      [],
      [{ ...claimedRow, attempt_count: 2, previous_status: 'PROCESSING' }],
      [{ id: 'attempt-old' }],
      [{ id: 'attempt-new' }],
    ]);

    await store.claimBatch({
      batchSize: 1,
      leaseDurationMs: 30_000,
      maxAttempts: 5,
      jobTypes: ['test.job'],
    });

    expect(query).toHaveBeenCalledTimes(5);
    expect(query.mock.calls[3]?.[0]).toContain("'LEASE_EXPIRED'");
    expect(query.mock.calls[3]?.[1]).toEqual([[claimedRow.id], [1]]);
    expect(query.mock.calls[4]?.[1]).toEqual([[claimedRow.id], [2]]);
  });

  it('dead-letters an expired lease that already reached the attempt limit', async () => {
    const { store, query } = makeStore([
      [{ id: claimedRow.id, attempt_count: 3 }],
      [{ id: 'attempt-expired' }],
      [],
      [],
    ]);

    await expect(
      store.claimBatch({
        batchSize: 1,
        leaseDurationMs: 30_000,
        maxAttempts: 3,
        jobTypes: ['test.job'],
      }),
    ).resolves.toEqual([]);

    expect(query.mock.calls[0]?.[0]).toContain("'DEAD_LETTER'");
    expect(query.mock.calls[0]?.[1]).toEqual([3, 1, ['test.job']]);
    expect(query.mock.calls[1]?.[1]).toEqual([[claimedRow.id], [3]]);
  });

  it('dead-letters ready legacy jobs already at the attempt limit', async () => {
    const { store, query } = makeStore([[], [{ id: claimedRow.id }], [], []]);

    await expect(
      store.claimBatch({
        batchSize: 1,
        leaseDurationMs: 30_000,
        maxAttempts: 3,
        jobTypes: ['test.job'],
      }),
    ).resolves.toEqual([]);

    expect(query.mock.calls[1]?.[0]).toContain("'RETRY_SCHEDULED'");
    expect(query.mock.calls[1]?.[0]).toContain('"attempts_in_cycle" >= $1');
    expect(query.mock.calls[1]?.[0]).toContain("'MAX_ATTEMPTS_REACHED'");
    expect(query.mock.calls[1]?.[1]).toEqual([3, 1, ['test.job']]);
  });

  it('rejects invalid claim configuration before opening a transaction', async () => {
    const { store, transaction } = makeStore([]);

    await expect(
      store.claimBatch({
        batchSize: 0,
        leaseDurationMs: 30_000,
        maxAttempts: 5,
        jobTypes: ['test.job'],
      }),
    ).rejects.toThrow('Outbox batch size must be a positive safe integer.');
    expect(transaction).not.toHaveBeenCalled();
  });

  it('refuses to claim or dead-letter jobs when no handler types are registered', async () => {
    const { store, transaction } = makeStore([]);

    await expect(
      store.claimBatch({
        batchSize: 1,
        leaseDurationMs: 30_000,
        maxAttempts: 5,
        jobTypes: [],
      }),
    ).rejects.toThrow('Outbox claim requires at least one non-empty job type.');
    expect(transaction).not.toHaveBeenCalled();
  });

  it('marks success only when the matching lease is still unexpired', async () => {
    const { store, query } = makeStore([
      [{ attempt_count: 1 }],
      [{ id: 'attempt-123' }],
    ]);

    await expect(
      store.markSucceeded(claimedRow.id, claimedRow.lease_token),
    ).resolves.toBe(true);

    expect(query.mock.calls[0]?.[0]).toContain('"lease_token" = $2');
    expect(query.mock.calls[0]?.[0]).toContain(
      '"lease_expires_at" > clock_timestamp()',
    );
    expect(query.mock.calls[0]?.[0]).toContain('"last_error_sanitized" = NULL');
    expect(query.mock.calls[1]?.[1]).toEqual([claimedRow.id, 1]);
  });

  it('rejects a stale or expired lease without changing its attempt history', async () => {
    const { store, query } = makeStore([[]]);

    await expect(
      store.markSucceeded(claimedRow.id, 'stale-lease-token'),
    ).resolves.toBe(false);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('renews only the current unexpired lease owner', async () => {
    const query = vi.fn().mockResolvedValue([[{ id: claimedRow.id }], 1]);
    const store = new OutboxWorkerStore({ query } as unknown as DataSource);

    await expect(
      store.renewLease(claimedRow.id, claimedRow.lease_token, 30_000),
    ).resolves.toBe(true);

    expect(query.mock.calls[0]?.[0]).toContain('"lease_token" = $2');
    expect(query.mock.calls[0]?.[0]).toContain(
      '"lease_expires_at" > clock_timestamp()',
    );
    expect(query.mock.calls[0]?.[1]).toEqual([
      claimedRow.id,
      claimedRow.lease_token,
      30_000,
    ]);
  });

  it('schedules bounded-jitter retries without persisting arbitrary error messages', async () => {
    const { store, query } = makeStore([
      [{ attempt_count: 1, status: 'RETRY_SCHEDULED' }],
      [{ id: 'attempt-123' }],
    ]);

    await expect(
      store.markFailed(
        claimedRow.id,
        claimedRow.lease_token,
        new Error(
          'Authorization: Bearer eyJhbGciOi...; {"password":"hunter2"}',
        ),
        { maxAttempts: 3, baseDelayMs: 1_000, maxDelayMs: 30_000 },
      ),
    ).resolves.toEqual({ status: 'RETRY_SCHEDULED', attemptCount: 1 });

    const [sql, parameters] = query.mock.calls[0] ?? [];
    expect(sql).toContain('random() * LEAST');
    expect(parameters).toEqual([
      claimedRow.id,
      claimedRow.lease_token,
      3,
      1_000,
      30_000,
      'UNEXPECTED_HANDLER_ERROR',
    ]);
    expect(query.mock.calls[1]?.[1]).toEqual([
      claimedRow.id,
      1,
      'RETRY_SCHEDULED',
      'UNEXPECTED_HANDLER_ERROR',
    ]);
    expect(JSON.stringify(parameters)).not.toContain('eyJhbGciOi');
    expect(JSON.stringify(parameters)).not.toContain('hunter2');
  });

  it('persists a validated safe error code from OutboxJobError', async () => {
    const { store, query } = makeStore([
      [{ attempt_count: 1, status: 'RETRY_SCHEDULED' }],
      [{ id: 'attempt-123' }],
    ]);

    await store.markFailed(
      claimedRow.id,
      claimedRow.lease_token,
      new OutboxJobError('PROVIDER_TIMEOUT'),
      { maxAttempts: 3, baseDelayMs: 1_000, maxDelayMs: 30_000 },
    );

    expect(query.mock.calls[0]?.[1]?.[5]).toBe('PROVIDER_TIMEOUT');
  });

  it('rejects error codes that could include arbitrary message content', () => {
    expect(() => new OutboxJobError('SECRET_VALUE_ABC' as never)).toThrow(
      'Outbox error code is not in the safe error-code allowlist.',
    );
  });

  it('dead-letters a failure at the configured attempt limit', async () => {
    const { store, query } = makeStore([
      [{ attempt_count: 8, status: 'DEAD_LETTER' }],
      [{ id: 'attempt-123' }],
    ]);

    await expect(
      store.markFailed(
        claimedRow.id,
        claimedRow.lease_token,
        new Error('provider unavailable'),
        { maxAttempts: 3, baseDelayMs: 1_000, maxDelayMs: 30_000 },
      ),
    ).resolves.toEqual({ status: 'DEAD_LETTER', attemptCount: 8 });

    expect(query.mock.calls[0]?.[0]).toContain(
      'WHEN "attempts_in_cycle" >= $3 THEN \'DEAD_LETTER\'',
    );
    expect(query.mock.calls[1]?.[1]).toEqual([
      claimedRow.id,
      8,
      'DEAD_LETTER',
      'UNEXPECTED_HANDLER_ERROR',
    ]);
  });

  it('refuses to finalize a job when its current attempt record is missing', async () => {
    const { store } = makeStore([[{ attempt_count: 1 }], []]);

    await expect(
      store.markSucceeded(claimedRow.id, claimedRow.lease_token),
    ).rejects.toThrow('Could not finalize the current Outbox attempt.');
  });

  it('validates retry policy before opening a transaction', async () => {
    const { store, transaction } = makeStore([]);

    await expect(
      store.markFailed(
        claimedRow.id,
        claimedRow.lease_token,
        new Error('failure'),
        { maxAttempts: 3, baseDelayMs: 2_000, maxDelayMs: 1_000 },
      ),
    ).rejects.toThrow('Base retry delay cannot exceed maximum retry delay.');
    expect(transaction).not.toHaveBeenCalled();
  });
});
