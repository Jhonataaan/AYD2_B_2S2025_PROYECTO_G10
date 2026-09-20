import type { QueryRunner } from 'typeorm';
import { UpgradeOutboxEventsToJobs1789003500000 } from './1789003500000-upgrade-outbox-events-to-jobs.js';

describe('UpgradeOutboxEventsToJobs1789003500000', () => {
  it('preserves legacy rows while upgrading names, states, deduplication and attempts', async () => {
    const query = vi.fn().mockResolvedValue(undefined);
    const queryRunner = { query } as unknown as QueryRunner;

    await new UpgradeOutboxEventsToJobs1789003500000().up(queryRunner);

    expect(query).toHaveBeenCalledTimes(6);
    expect(query.mock.calls[0]?.[0]).toContain('last_error');
    expect(query.mock.calls[0]?.[0]).toContain("'PROCESSING'");
    expect(query.mock.calls[1]?.[0]).toContain(
      'DROP INDEX IF EXISTS "integration"."idx_outbox_events_ready"',
    );
    expect(query.mock.calls[2]?.[0]).toContain('RENAME TO "outbox_jobs"');
    expect(query.mock.calls[2]?.[0]).toContain(
      'RENAME COLUMN "event_type" TO "job_type"',
    );
    expect(query.mock.calls[2]?.[0]).toContain(
      'SET "deduplication_key" = "id"::text',
    );
    expect(query.mock.calls[2]?.[0]).toContain("WHEN 'DONE' THEN 'SUCCESS'");
    expect(query.mock.calls[2]?.[0]).toContain(
      "WHEN 'DEAD' THEN 'DEAD_LETTER'",
    );
    expect(query.mock.calls[3]?.[0]).toContain('"chk_outbox_jobs_lease_state"');
    expect(query.mock.calls[4]?.[0]).toContain(
      '"integration"."outbox_job_attempts"',
    );
    expect(query.mock.calls[5]?.[0]).toContain(
      '"idx_outbox_jobs_deduplication"',
    );
    expect(query.mock.calls[5]?.[0]).toContain(
      '"idx_outbox_jobs_job_type_created"',
    );
    expect(query.mock.calls[5]?.[0]).toContain(
      '"idx_outbox_jobs_aggregate_id_created"',
    );
  });

  it('guards against losing active claims, unsanitized errors or inconsistent completion timestamps', async () => {
    const query = vi.fn().mockResolvedValue(undefined);
    const queryRunner = { query } as unknown as QueryRunner;

    await new UpgradeOutboxEventsToJobs1789003500000().up(queryRunner);

    expect(query.mock.calls[0]?.[0]).toContain('"claimed_at" IS NOT NULL');
    expect(query.mock.calls[0]?.[0]).toContain('"last_error" IS NOT NULL');
    expect(query.mock.calls[0]?.[0]).toContain(
      '("status" = \'DONE\') <> ("processed_at" IS NOT NULL)',
    );
  });

  it('refuses rollback when the new outbox contains jobs or attempt history', async () => {
    const query = vi.fn().mockResolvedValue(undefined);
    const queryRunner = { query } as unknown as QueryRunner;

    await new UpgradeOutboxEventsToJobs1789003500000().down(queryRunner);

    expect(query.mock.calls[0]?.[0]).toContain('outbox_job_attempts');
    expect(query.mock.calls[0]?.[0]).toContain('outbox_jobs');
    expect(query.mock.calls[0]?.[0]).toContain('RAISE EXCEPTION');
  });

  it('restores the legacy schema only when rollback is safe', async () => {
    const query = vi.fn().mockResolvedValue(undefined);
    const queryRunner = { query } as unknown as QueryRunner;

    await new UpgradeOutboxEventsToJobs1789003500000().down(queryRunner);

    expect(query).toHaveBeenCalledTimes(4);
    expect(query.mock.calls[1]?.[0]).toContain(
      'DROP TABLE "integration"."outbox_job_attempts"',
    );
    expect(query.mock.calls[1]?.[0]).toContain(
      '"idx_outbox_jobs_job_type_created"',
    );
    expect(query.mock.calls[1]?.[0]).toContain(
      '"idx_outbox_jobs_aggregate_id_created"',
    );
    expect(query.mock.calls[2]?.[0]).toContain("WHEN 'SUCCESS' THEN 'DONE'");
    expect(query.mock.calls[2]?.[0]).toContain('RENAME TO "outbox_events"');
    expect(query.mock.calls[3]?.[0]).toContain('"idx_outbox_events_ready"');
  });
});
