import type { EntityManager } from 'typeorm';
import { OutboxService } from './outbox.service.js';

describe('OutboxService', () => {
  const service = new OutboxService();
  const event = {
    eventType: 'test.event',
    aggregateType: 'TEST_AGGREGATE',
    aggregateId: 'aggregate-123',
    payload: { value: 'sample' },
    correlationId: 'correlation-456',
  };

  it('writes through the active business transaction manager and returns a stable event ID', async () => {
    const query = vi.fn().mockResolvedValue([{ id: 'event-789' }]);
    const transactionManager = {
      queryRunner: { isTransactionActive: true },
      query,
    } as unknown as EntityManager;

    await expect(service.enqueue(transactionManager, event)).resolves.toBe(
      'event-789',
    );

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO "integration"."outbox_events"'),
      [
        event.eventType,
        event.aggregateType,
        event.aggregateId,
        JSON.stringify(event.payload),
        event.correlationId,
      ],
    );
  });

  it('refuses to enqueue outside an active transaction', async () => {
    const query = vi.fn();
    const transactionManager = {
      queryRunner: { isTransactionActive: false },
      query,
    } as unknown as EntityManager;

    await expect(service.enqueue(transactionManager, event)).rejects.toThrow(
      'Outbox events must be enqueued with an active business transaction.',
    );
    expect(query).not.toHaveBeenCalled();
  });

  it('fails if the database insert does not return an event ID', async () => {
    const query = vi.fn().mockResolvedValue([]);
    const transactionManager = {
      queryRunner: { isTransactionActive: true },
      query,
    } as unknown as EntityManager;

    await expect(service.enqueue(transactionManager, event)).rejects.toThrow(
      'Outbox insert did not return an event ID.',
    );
  });
});
