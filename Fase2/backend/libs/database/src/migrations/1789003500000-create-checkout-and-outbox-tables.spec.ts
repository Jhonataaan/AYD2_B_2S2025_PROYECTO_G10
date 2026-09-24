import type { QueryRunner } from 'typeorm';
import { CreateCheckoutAndOutboxTables1789003500000 } from './1789003500000-create-checkout-and-outbox-tables.js';

describe('CreateCheckoutAndOutboxTables1789003500000', () => {
  it('creates checkout delivery storage without introducing a second Outbox table', async () => {
    const query = vi.fn().mockResolvedValue(undefined);
    const queryRunner = { query } as unknown as QueryRunner;

    await new CreateCheckoutAndOutboxTables1789003500000().up(queryRunner);

    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0]?.[0]).toContain('"orders"."order_deliveries"');
    expect(query.mock.calls[0]?.[0]).not.toContain('outbox_messages');
  });

  it('does not drop legacy Outbox data during rollback', async () => {
    const query = vi.fn().mockResolvedValue(undefined);
    const queryRunner = { query } as unknown as QueryRunner;

    await new CreateCheckoutAndOutboxTables1789003500000().down(queryRunner);

    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0]?.[0]).toContain('DROP TABLE IF EXISTS "orders"."order_deliveries"');
    expect(query.mock.calls[0]?.[0]).not.toContain('outbox_messages');
  });
});
