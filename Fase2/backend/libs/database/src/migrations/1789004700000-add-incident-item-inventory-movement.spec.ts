import type { QueryRunner } from 'typeorm';
import { AddIncidentItemInventoryMovement1789004700000 } from './1789004700000-add-incident-item-inventory-movement.js';

describe('AddIncidentItemInventoryMovement1789004700000', () => {
  it('agrega una referencia opcional y auditable por ítem', async () => {
    const query = vi.fn().mockResolvedValue(undefined);
    const queryRunner = { query } as unknown as QueryRunner;

    await new AddIncidentItemInventoryMovement1789004700000().up(queryRunner);

    const statements = query.mock.calls.map(([sql]) => String(sql));
    expect(statements).toHaveLength(4);
    expect(statements[0]).toContain('"inventory_movement_id" UUID NULL');
    expect(statements[1]).toContain(
      'REFERENCES "inventory"."inventory_movements" ("id")',
    );
    expect(statements[2]).toContain(
      '"idx_incident_items_inventory_movement_id"',
    );
    expect(statements[3]).toContain('Movimiento de inventario');
  });

  it('revierte únicamente la referencia añadida a los ítems', async () => {
    const query = vi.fn().mockResolvedValue(undefined);
    const queryRunner = { query } as unknown as QueryRunner;

    await new AddIncidentItemInventoryMovement1789004700000().down(queryRunner);

    const statements = query.mock.calls.map(([sql]) => String(sql));
    expect(statements).toHaveLength(3);
    expect(statements[0]).toContain('DROP INDEX IF EXISTS');
    expect(statements[1]).toContain('DROP CONSTRAINT IF EXISTS');
    expect(statements[2]).toContain('DROP COLUMN IF EXISTS "inventory_movement_id"');
  });
});
