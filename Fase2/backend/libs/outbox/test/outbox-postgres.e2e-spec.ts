import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { describe, expect, it, beforeAll, afterAll, afterEach } from 'vitest';
import { createDatabaseOptions } from '@sgo/database';
import { OutboxQueryService } from '../src/application/outbox-query.service.js';
import { OutboxReprocessService } from '../src/application/outbox-reprocess.service.js';
import { OutboxService } from '../src/application/outbox.service.js';
import { OutboxJobAttemptEntity } from '../src/infrastructure/persistence/outbox-job-attempt.entity.js';
import { OutboxJobEntity } from '../src/infrastructure/persistence/outbox-job.entity.js';
import { OutboxJobReprocessEntity } from '../src/infrastructure/persistence/outbox-job-reprocess.entity.js';
import { OutboxWorkerStore } from '../src/infrastructure/postgres/outbox-worker.store.js';

const postgresDescribe =
  process.env.RUN_OUTBOX_POSTGRES_E2E === 'true' ? describe : describe.skip;

interface TestJob {
  id: string;
  jobType: string;
  deduplicationKey: string;
}

interface InsertJobOptions {
  status?: 'PENDING' | 'DEAD_LETTER';
  attemptCount?: number;
  attemptsInCycle?: number;
  payload?: Record<string, unknown>;
}

postgresDescribe('Outbox PostgreSQL integration', () => {
  let dataSource: DataSource;
  let workerStore: OutboxWorkerStore;
  const jobIds: string[] = [];

  beforeAll(async () => {
    if (
      process.env.DB_HOST !== 'postgres-outbox-test' ||
      process.env.DB_NAME !== 'sgo_outbox_test' ||
      process.env.DB_USER !== 'sgo_test'
    ) {
      throw new Error(
        'Refusing Outbox integration tests without the dedicated postgres-outbox-test database.',
      );
    }

    const databaseOptions = createDatabaseOptions({
      ...process.env,
      DATABASE_URL: undefined,
      DB_HOST: 'postgres-outbox-test',
      DB_PORT: '5432',
      DB_USER: 'sgo_test',
      DB_PASSWORD: 'outbox_test_only',
      DB_NAME: 'sgo_outbox_test',
      DB_SSL: 'false',
    });
    dataSource = new DataSource({
      ...databaseOptions,
      entities: [
        OutboxJobEntity,
        OutboxJobAttemptEntity,
        OutboxJobReprocessEntity,
      ],
    });
    await dataSource.initialize();
    await dataSource.runMigrations({ transaction: 'all' });
    workerStore = new OutboxWorkerStore(dataSource);
  }, 60_000);

  afterEach(async () => {
    if (dataSource?.isInitialized && jobIds.length > 0) {
      await dataSource.query(
        'DELETE FROM "integration"."outbox_jobs" WHERE "id" = ANY($1::uuid[])',
        [jobIds],
      );
      jobIds.length = 0;
    }
  });

  afterAll(async () => {
    if (dataSource?.isInitialized) await dataSource.destroy();
  });

  it('prevents two concurrent workers from claiming the same job', async () => {
    const job = await insertJob();
    const options = {
      batchSize: 1,
      leaseDurationMs: 60_000,
      maxAttempts: 5,
      jobTypes: [job.jobType],
    };

    const claims = await Promise.all([
      workerStore.claimBatch(options),
      new OutboxWorkerStore(dataSource).claimBatch(options),
    ]);

    expect(claims.flat().map((claim) => claim.id)).toEqual([job.id]);
    const attempts = (await dataSource.query(
      'SELECT COUNT(*)::integer AS count FROM "integration"."outbox_job_attempts" WHERE "job_id" = $1',
      [job.id],
    )) as Array<{ count: number }>;
    expect(attempts[0]?.count).toBe(1);
  });

  it('recovers a lease after a worker restart and fences the expired owner', async () => {
    const job = await insertJob();
    const options = {
      batchSize: 1,
      leaseDurationMs: 60_000,
      maxAttempts: 5,
      jobTypes: [job.jobType],
    };
    const [firstClaim] = await workerStore.claimBatch(options);
    expect(firstClaim).toBeDefined();

    await dataSource.query(
      `UPDATE "integration"."outbox_jobs"
       SET "lease_expires_at" = clock_timestamp() - INTERVAL '1 second'
       WHERE "id" = $1`,
      [job.id],
    );

    expect(
      await workerStore.markSucceeded(job.id, firstClaim!.leaseToken),
    ).toBe(false);

    const [restartedClaim] = await new OutboxWorkerStore(dataSource).claimBatch(
      options,
    );
    expect(restartedClaim).toMatchObject({
      id: job.id,
      attemptCount: 2,
    });
    expect(
      await workerStore.markFailed(
        job.id,
        firstClaim!.leaseToken,
        new Error('stale worker'),
        { maxAttempts: 5, baseDelayMs: 100, maxDelayMs: 1_000 },
      ),
    ).toBeNull();

    const attempts = (await dataSource.query(
      `SELECT "attempt_number", "status"
       FROM "integration"."outbox_job_attempts"
       WHERE "job_id" = $1
       ORDER BY "attempt_number"`,
      [job.id],
    )) as Array<{ attempt_number: number; status: string }>;
    expect(attempts).toEqual([
      { attempt_number: 1, status: 'LEASE_EXPIRED' },
      { attempt_number: 2, status: 'PROCESSING' },
    ]);
  });

  it('keeps the enqueue and business transaction atomic and deduplicates repeats', async () => {
    const outbox = new OutboxService();
    const jobType = `outbox.test.${randomUUID()}`;
    const deduplicationKey = randomUUID();
    const job = {
      jobType,
      aggregateType: 'test.aggregate',
      aggregateId: randomUUID(),
      payloadVersion: 1,
      payload: { safeValue: 'test' },
      deduplicationKey,
    };

    const [firstId, duplicateId] = await dataSource.transaction(
      async (manager) => [
        await outbox.enqueue(manager, job),
        await outbox.enqueue(manager, job),
      ],
    );
    jobIds.push(firstId!);
    expect(duplicateId).toBe(firstId);

    const rollbackKey = randomUUID();
    await expect(
      dataSource.transaction(async (manager) => {
        await outbox.enqueue(manager, {
          ...job,
          deduplicationKey: rollbackKey,
        });
        throw new Error('Simulated business transaction failure.');
      }),
    ).rejects.toThrow('Simulated business transaction failure.');

    const rolledBack = (await dataSource.query(
      `SELECT COUNT(*)::integer AS count
       FROM "integration"."outbox_jobs"
       WHERE "job_type" = $1 AND "deduplication_key" = $2`,
      [jobType, rollbackKey],
    )) as Array<{ count: number }>;
    expect(rolledBack[0]?.count).toBe(0);
  });

  it('makes concurrent same-key reprocess idempotent and rolls back a failed audit write', async () => {
    const job = await insertJob({
      status: 'DEAD_LETTER',
      attemptCount: 3,
      attemptsInCycle: 3,
    });
    const reprocess = new OutboxReprocessService(dataSource);
    const idempotencyKey = randomUUID();
    const requestedBy = randomUUID();

    const receipts = await Promise.all([
      reprocess.reprocessDeadLetter(job.id, idempotencyKey, requestedBy),
      reprocess.reprocessDeadLetter(job.id, idempotencyKey, requestedBy),
    ]);
    expect(receipts[0]).toEqual(receipts[1]);

    const jobRows = (await dataSource.query(
      `SELECT "status", "attempt_count", "attempts_in_cycle"
       FROM "integration"."outbox_jobs" WHERE "id" = $1`,
      [job.id],
    )) as Array<{
      status: string;
      attempt_count: number;
      attempts_in_cycle: number;
    }>;
    expect(jobRows[0]).toEqual({
      status: 'PENDING',
      attempt_count: 3,
      attempts_in_cycle: 0,
    });

    const auditRows = (await dataSource.query(
      'SELECT COUNT(*)::integer AS count FROM "integration"."outbox_job_reprocesses" WHERE "job_id" = $1 AND "idempotency_key" = $2',
      [job.id, idempotencyKey],
    )) as Array<{ count: number }>;
    expect(auditRows[0]?.count).toBe(1);

    const [replayedClaim] = await workerStore.claimBatch({
      batchSize: 1,
      leaseDurationMs: 60_000,
      maxAttempts: 3,
      jobTypes: [job.jobType],
    });
    expect(replayedClaim).toMatchObject({ id: job.id, attemptCount: 4 });
    const nextAttempt = (await dataSource.query(
      `SELECT "attempt_number" FROM "integration"."outbox_job_attempts"
       WHERE "job_id" = $1 AND "status" = 'PROCESSING'`,
      [job.id],
    )) as Array<{ attempt_number: number }>;
    expect(nextAttempt[0]?.attempt_number).toBe(4);

    const rollbackJob = await insertJob({ status: 'DEAD_LETTER' });
    await expect(
      reprocess.reprocessDeadLetter(rollbackJob.id, randomUUID(), 'not-a-uuid'),
    ).rejects.toThrow();

    const rollbackState = (await dataSource.query(
      `SELECT job."status", COUNT(reprocess."id")::integer AS reprocess_count
       FROM "integration"."outbox_jobs" AS job
       LEFT JOIN "integration"."outbox_job_reprocesses" AS reprocess
         ON reprocess."job_id" = job."id"
       WHERE job."id" = $1
       GROUP BY job."status"`,
      [rollbackJob.id],
    )) as Array<{ status: string; reprocess_count: number }>;
    expect(rollbackState[0]).toEqual({
      status: 'DEAD_LETTER',
      reprocess_count: 0,
    });
  });

  it('excludes payload values containing sensitive data from technical detail', async () => {
    const secret = 'do-not-serialize-this-payload';
    const job = await insertJob({
      payload: {
        nested: { authorization: secret, cardNumber: '4111111111111111' },
      },
    });
    const query = new OutboxQueryService(
      dataSource.getRepository(OutboxJobEntity),
      dataSource.getRepository(OutboxJobAttemptEntity),
    );

    const detail = await query.findJobDetail(job.id);
    expect(detail).not.toHaveProperty('payload');
    expect(JSON.stringify(detail)).not.toContain(secret);
    expect(detail.payloadVersion).toBe(1);
  });

  it('uses an inclusive lower and exclusive upper creation timestamp', async () => {
    const included = await insertJob();
    const excluded = await insertJob();
    const createdFrom = '2026-09-20T00:00:00.000Z';
    const createdBefore = '2026-09-20T00:00:00.001Z';
    await dataSource.query(
      'UPDATE "integration"."outbox_jobs" SET "created_at" = $2 WHERE "id" = $1',
      [included.id, createdFrom],
    );
    await dataSource.query(
      'UPDATE "integration"."outbox_jobs" SET "created_at" = $2 WHERE "id" = $1',
      [excluded.id, createdBefore],
    );
    const query = new OutboxQueryService(
      dataSource.getRepository(OutboxJobEntity),
      dataSource.getRepository(OutboxJobAttemptEntity),
    );

    const result = await query.findJobs({
      page: 1,
      pageSize: 100,
      createdFrom,
      createdBefore,
    });
    expect(result.items.map((item) => item.id)).toEqual([included.id]);
  });

  it('conserva en métricas las reprogramaciones de un trabajo que llegó a dead letter', async () => {
    const job = await insertJob({
      status: 'DEAD_LETTER',
      attemptCount: 3,
      attemptsInCycle: 3,
    });
    await dataSource.query(
      `INSERT INTO "integration"."outbox_job_attempts" (
         "job_id", "attempt_number", "status", "started_at", "finished_at",
         "error_sanitized"
       ) VALUES
         ($1, 1, 'RETRY_SCHEDULED', now() - interval '3 minutes', now() - interval '2 minutes', 'PROVIDER_UNAVAILABLE'),
         ($1, 2, 'RETRY_SCHEDULED', now() - interval '2 minutes', now() - interval '1 minute', 'PROVIDER_UNAVAILABLE'),
         ($1, 3, 'DEAD_LETTER', now() - interval '1 minute', now(), 'PROVIDER_UNAVAILABLE')`,
      [job.id],
    );
    const query = new OutboxQueryService(
      dataSource.getRepository(OutboxJobEntity),
      dataSource.getRepository(OutboxJobAttemptEntity),
    );

    await expect(query.getPanelMetrics()).resolves.toMatchObject({
      retryScheduledCount: 0,
      retryAttemptCount: 2,
      deadLetterCount: 1,
    });
  });

  async function insertJob(options: InsertJobOptions = {}): Promise<TestJob> {
    const jobType = `outbox.test.${randomUUID()}`;
    const deduplicationKey = randomUUID();
    const rows = (await dataSource.query(
      `INSERT INTO "integration"."outbox_jobs" (
         "job_type", "aggregate_type", "aggregate_id", "payload_version",
         "payload", "deduplication_key", "status", "attempt_count",
         "attempts_in_cycle"
       ) VALUES ($1, 'test.aggregate', $2, 1, $3::jsonb, $4, $5, $6, $7)
       RETURNING "id"`,
      [
        jobType,
        randomUUID(),
        JSON.stringify(options.payload ?? { test: true }),
        deduplicationKey,
        options.status ?? 'PENDING',
        options.attemptCount ?? 0,
        options.attemptsInCycle ?? 0,
      ],
    )) as Array<{ id: string }>;
    const row = rows[0];
    if (!row) throw new Error('Could not create Outbox integration fixture.');
    jobIds.push(row.id);
    return { id: row.id, jobType, deduplicationKey };
  }
});
