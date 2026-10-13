import type { QueryRunner } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import { CreateErpSimulatorHistory1789005200000 } from './1789005200000-create-erp-simulator-history.js';

describe('CreateErpSimulatorHistory1789005200000', () => {
  it('crea ventas y pagos con unicidad e integridad por cliente y orden', async () => {
    const query = vi.fn().mockResolvedValue(undefined);
    await new CreateErpSimulatorHistory1789005200000().up({ query } as unknown as QueryRunner);
    const sql = query.mock.calls.map(([statement]) => statement).join('\n');
    expect(sql).toContain('CREATE SCHEMA IF NOT EXISTS "erp_simulator"');
    expect(sql).toContain('CREATE TABLE "erp_simulator"."customer_sales"');
    expect(sql).toContain('CREATE TABLE "erp_simulator"."customer_payments"');
    expect(sql).toContain('UNIQUE ("order_id", "customer_id")');
    expect(sql).toContain('FOREIGN KEY ("order_id", "customer_id")');
    expect(sql).toContain('"idempotency_key" TEXT NOT NULL UNIQUE');
  });
});
