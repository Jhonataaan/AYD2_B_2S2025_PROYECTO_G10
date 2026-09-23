import type { QueryRunner } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import { CreateShipmentTables1789004400000 } from './1789004400000-create-shipment-tables.js';

describe('CreateShipmentTables1789004400000', () => {
  it('creates shipments, shipment_items, and tracking_events with event_id unique deduplication', async () => {
    const query = vi.fn().mockResolvedValue(undefined);
    const queryRunner = { query } as unknown as QueryRunner;

    await new CreateShipmentTables1789004400000().up(queryRunner);

    expect(query).toHaveBeenCalledTimes(4);
    expect(query.mock.calls[0]?.[0]).toContain('CREATE SCHEMA IF NOT EXISTS "logistics"');
    expect(query.mock.calls[1]?.[0]).toContain('"logistics"."shipments"');
    expect(query.mock.calls[2]?.[0]).toContain('"logistics"."shipment_items"');
    expect(query.mock.calls[3]?.[0]).toContain('"logistics"."tracking_events"');
    expect(query.mock.calls[3]?.[0]).toContain('"uq_tracking_events_event_id" UNIQUE ("event_id")');
  });

  it('drops tables in reverse dependency order during rollback', async () => {
    const query = vi.fn().mockResolvedValue(undefined);
    const queryRunner = { query } as unknown as QueryRunner;

    await new CreateShipmentTables1789004400000().down(queryRunner);

    expect(query).toHaveBeenCalledTimes(3);
    expect(query.mock.calls[0]?.[0]).toContain('DROP TABLE IF EXISTS "logistics"."tracking_events"');
    expect(query.mock.calls[1]?.[0]).toContain('DROP TABLE IF EXISTS "logistics"."shipment_items"');
    expect(query.mock.calls[2]?.[0]).toContain('DROP TABLE IF EXISTS "logistics"."shipments"');
  });
});
