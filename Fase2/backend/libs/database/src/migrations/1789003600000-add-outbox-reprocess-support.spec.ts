import type { QueryRunner } from 'typeorm';
import { AddOutboxReprocessSupport1789003600000 } from './1789003600000-add-outbox-reprocess-support.js';

describe('AddOutboxReprocessSupport1789003600000', () => {
  it('preserves lifetime attempt counts and adds a durable idempotency ledger', async () => {
    const query = vi.fn().mockResolvedValue(undefined);
    const queryRunner = { query } as unknown as QueryRunner;

    await new AddOutboxReprocessSupport1789003600000().up(queryRunner);

    expect(query).toHaveBeenCalledTimes(3);
    expect(query.mock.calls[0]?.[0]).toContain(
      'ADD COLUMN "attempts_in_cycle" INTEGER NOT NULL DEFAULT 0',
    );
    expect(query.mock.calls[1]?.[0]).toContain(
      'SET "attempts_in_cycle" = "attempt_count"',
    );
    expect(query.mock.calls[1]?.[0]).toContain(
      '"chk_outbox_jobs_attempts_in_cycle"',
    );
    expect(query.mock.calls[2]?.[0]).toContain(
      '"integration"."outbox_job_reprocesses"',
    );
    expect(query.mock.calls[2]?.[0]).toContain(
      'UNIQUE ("job_id", "idempotency_key")',
    );
    expect(query.mock.calls[2]?.[0]).toContain('"requested_by" UUID NOT NULL');
  });

  it('refuses rollback once an operator reprocess audit record exists', async () => {
    const query = vi.fn().mockResolvedValue(undefined);
    const queryRunner = { query } as unknown as QueryRunner;

    await new AddOutboxReprocessSupport1789003600000().down(queryRunner);

    expect(query).toHaveBeenCalledTimes(3);
    expect(query.mock.calls[0]?.[0]).toContain('RAISE EXCEPTION');
    expect(query.mock.calls[0]?.[0]).toContain('outbox_job_reprocesses');
    expect(query.mock.calls[2]?.[0]).toContain(
      'DROP COLUMN "attempts_in_cycle"',
    );
  });
});
