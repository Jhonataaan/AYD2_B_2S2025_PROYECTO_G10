import type { QueryRunner } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import { NotifyNotificationHistoryChanges1789005100000 } from './1789005100000-notify-notification-history-changes.js';

describe('Migración de señales de historial', () => {
  it('señala INSERT y UPDATE con solo el identificador y sin crear otra tabla', async () => {
    const query = vi.fn().mockResolvedValue([]);
    await new NotifyNotificationHistoryChanges1789005100000().up({
      query,
    } as unknown as QueryRunner);
    const sql = query.mock.calls.map(([statement]) => statement).join('\n');
    expect(sql).toContain(
      'pg_notify(\'sgo_notification_history_changed\', NEW."id"::text)',
    );
    expect(sql).toContain('AFTER INSERT');
    expect(sql).toContain('AFTER UPDATE');
    expect(sql).toContain('OLD.* IS DISTINCT FROM NEW.*');
    expect(sql).not.toContain('CREATE TABLE');
    expect(sql).not.toContain('NEW."user_id"');
  });

  it('revierte los triggers antes de eliminar la función sin tocar el historial', async () => {
    const query = vi.fn().mockResolvedValue([]);
    await new NotifyNotificationHistoryChanges1789005100000().down({
      query,
    } as unknown as QueryRunner);
    expect(query.mock.calls[0][0]).toContain('DROP TRIGGER');
    expect(query.mock.calls[2][0]).toContain('DROP FUNCTION');
    expect(query.mock.calls.map(([sql]) => sql).join()).not.toContain(
      'DROP TABLE',
    );
  });
});
