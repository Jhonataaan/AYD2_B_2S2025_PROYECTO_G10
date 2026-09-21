import type { QueryRunner } from 'typeorm';
import { CreateNotificationTables1789003700000 } from './1789003700000-create-notification-tables.js';

describe('CreateNotificationTables1789003700000', () => {
  it('creates user-scoped preferences and sanitized, idempotent delivery history', async () => {
    const query = vi.fn().mockResolvedValue(undefined);
    const queryRunner = { query } as unknown as QueryRunner;

    await new CreateNotificationTables1789003700000().up(queryRunner);

    expect(query).toHaveBeenCalledTimes(4);
    expect(query.mock.calls[0]?.[0]).toContain(
      'CREATE SCHEMA IF NOT EXISTS "notifications"',
    );
    expect(query.mock.calls[1]?.[0]).toContain(
      'PRIMARY KEY ("user_id", "channel")',
    );
    expect(query.mock.calls[2]?.[0]).toContain(
      '"deduplication_key" VARCHAR(200) NOT NULL UNIQUE',
    );
    expect(query.mock.calls[2]?.[0]).toContain("('PENDING', 'SENT', 'FAILED')");
    expect(query.mock.calls[2]?.[0]).toContain(
      '"sanitized_error_code" VARCHAR(80) NULL',
    );
    expect(query.mock.calls[2]?.[0]).not.toContain('"recipient"');
    expect(query.mock.calls[2]?.[0]).not.toContain('"payload"');
    expect(query.mock.calls[3]?.[0]).toContain(
      '"idx_notification_history_user_created"',
    );
  });

  it('drops only the notifications schema during rollback', async () => {
    const query = vi.fn().mockResolvedValue(undefined);
    const queryRunner = { query } as unknown as QueryRunner;

    await new CreateNotificationTables1789003700000().down(queryRunner);

    expect(query).toHaveBeenCalledTimes(3);
    expect(query.mock.calls[0]?.[0]).toContain('notification_history');
    expect(query.mock.calls[1]?.[0]).toContain('notification_preferences');
    expect(query.mock.calls[2]?.[0]).toContain(
      'DROP SCHEMA IF EXISTS "notifications"',
    );
  });
});
