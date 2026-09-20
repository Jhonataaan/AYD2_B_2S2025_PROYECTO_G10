import type { QueryRunner } from 'typeorm';
import { CreateOutboxEvents1789003400000 } from './1789003400000-create-outbox-events.js';

describe('CreateOutboxEvents1789003400000', () => {
  it('creates the integration outbox with claim, retry and inspection indexes', async () => {
    const query = vi.fn().mockResolvedValue(undefined);
    const queryRunner = { query } as unknown as QueryRunner;

    await new CreateOutboxEvents1789003400000().up(queryRunner);

    expect(query).toHaveBeenCalledTimes(4);
    expect(query).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('"integration"."outbox_events"'),
    );
    expect(query.mock.calls[0]?.[0]).toContain("'PROCESSING', 'RETRY'");
    expect(query.mock.calls[1]?.[0]).toContain('"idx_outbox_events_ready"');
    expect(query.mock.calls[2]?.[0]).toContain(
      '"idx_outbox_events_status_created"',
    );
    expect(query.mock.calls[3]?.[0]).toContain('"idx_outbox_events_aggregate"');
  });

  it('drops the outbox table on rollback', async () => {
    const query = vi.fn().mockResolvedValue(undefined);
    const queryRunner = { query } as unknown as QueryRunner;

    await new CreateOutboxEvents1789003400000().down(queryRunner);

    expect(query).toHaveBeenCalledWith(
      'DROP TABLE IF EXISTS "integration"."outbox_events";',
    );
  });
});
