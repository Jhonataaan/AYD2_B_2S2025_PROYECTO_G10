import { describe, expect, it, vi } from 'vitest';
import type { DataSource, Repository } from 'typeorm';
import { NotificationDeliveryStore } from './notification-delivery.store.js';
import { NotificationPreferenceEntity } from './infrastructure/persistence/notification-preference.entity.js';

function makeStore(query = vi.fn().mockResolvedValue([])) {
  const preferences = {
    find: vi.fn().mockResolvedValue([]),
  };
  const store = new NotificationDeliveryStore(
    { query } as unknown as DataSource,
    preferences as unknown as Repository<NotificationPreferenceEntity>,
  );

  return { store, query, preferences };
}

describe('NotificationDeliveryStore', () => {
  it('loads preferences through its owning repository with safe defaults', async () => {
    const { store, preferences } = makeStore();

    await expect(store.findPreferences('user-1')).resolves.toEqual({
      emailEnabled: true,
      smsEnabled: false,
      pushEnabled: false,
    });
    expect(preferences.find).toHaveBeenCalledWith({
      where: { userId: 'user-1' },
    });
  });

  it('applies explicit opt-ins without exposing identity contacts', async () => {
    const { store, preferences } = makeStore();
    preferences.find.mockResolvedValue([
      { channel: 'SMS', enabled: true },
      { channel: 'PUSH', enabled: true },
    ]);

    await expect(store.findPreferences('user-1')).resolves.toEqual({
      emailEnabled: true,
      smsEnabled: true,
      pushEnabled: true,
    });
  });

  it('keeps a sent history row sent when the same Outbox event is reclaimed', async () => {
    const query = vi.fn().mockResolvedValue([{ status: 'SENT' }]);
    const { store } = makeStore(query);
    const attempt = {
      userId: 'user-1',
      orderId: 'order-1',
      outboxJobId: 'job-1',
      deduplicationKey: 'notification:job-1:EMAIL',
      eventType: 'ORDER_STATUS_CHANGED',
      channel: 'EMAIL' as const,
      payloadVersion: 1,
      correlationId: 'correlation-1',
    };

    await expect(store.beginAttempt(attempt)).resolves.toBe(true);

    expect(query.mock.calls[0]?.[0]).toContain(
      'ON CONFLICT ("deduplication_key") DO UPDATE',
    );
    expect(query.mock.calls[0]?.[0]).toContain(
      'ELSE history."attempt_count" + 1',
    );
    expect(query.mock.calls[0]?.[0]).not.toContain('"recipient"');
    expect(query.mock.calls[0]?.[0]).not.toContain('"payload"');
    expect(query.mock.calls[0]?.[1]).toEqual([
      'user-1',
      'order-1',
      'job-1',
      'notification:job-1:EMAIL',
      'ORDER_STATUS_CHANGED',
      'EMAIL',
      1,
      'correlation-1',
    ]);
  });

  it('marks a message sent only after the adapter succeeds', async () => {
    const query = vi.fn().mockResolvedValue([{ id: 'history-1' }]);
    const { store } = makeStore(query);

    await store.markSent('notification:job-1:EMAIL');

    expect(query.mock.calls[0]?.[0]).toContain('"status" = \'SENT\'');
    expect(query.mock.calls[0]?.[0]).toContain('COALESCE("sent_at"');
    expect(query.mock.calls[0]?.[1]).toEqual(['notification:job-1:EMAIL']);
  });

  it('updates a failed delivery without replacing its per-channel attempt count', async () => {
    const query = vi.fn().mockResolvedValue([{ id: 'history-1' }]);
    const { store } = makeStore(query);

    await store.markFailed(
      'notification:job-1:EMAIL',
      'PENDING',
      'PROVIDER_TIMEOUT',
    );

    expect(query.mock.calls[0]?.[0]).toContain('"status" = $2');
    expect(query.mock.calls[0]?.[0]).not.toContain('"attempt_count" =');
    expect(query.mock.calls[0]?.[1]).toEqual([
      'notification:job-1:EMAIL',
      'PENDING',
      'PROVIDER_TIMEOUT',
    ]);
  });
});
