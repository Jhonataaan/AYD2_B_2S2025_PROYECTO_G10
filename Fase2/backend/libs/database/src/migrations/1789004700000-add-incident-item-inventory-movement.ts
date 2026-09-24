import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddIncidentItemInventoryMovement1789004700000
  implements MigrationInterface
{
  name = 'AddIncidentItemInventoryMovement1789004700000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "support"."incident_items"
      ADD COLUMN IF NOT EXISTS "inventory_movement_id" UUID NULL;
    `);

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1
          FROM pg_constraint
          WHERE conname = 'fk_incident_items_inventory_movement'
            AND conrelid = 'support.incident_items'::regclass
        ) THEN
          ALTER TABLE "support"."incident_items"
          ADD CONSTRAINT "fk_incident_items_inventory_movement"
          FOREIGN KEY ("inventory_movement_id")
          REFERENCES "inventory"."inventory_movements" ("id")
          ON DELETE RESTRICT;
        END IF;
      END $$;
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_incident_items_inventory_movement_id"
      ON "support"."incident_items" ("inventory_movement_id");
    `);

    await queryRunner.query(`
      COMMENT ON COLUMN "support"."incident_items"."inventory_movement_id"
      IS 'Movimiento de inventario asociado al reingreso de este ítem.';
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX IF EXISTS "support"."idx_incident_items_inventory_movement_id";
    `);
    await queryRunner.query(`
      ALTER TABLE "support"."incident_items"
      DROP CONSTRAINT IF EXISTS "fk_incident_items_inventory_movement";
    `);
    await queryRunner.query(`
      ALTER TABLE "support"."incident_items"
      DROP COLUMN IF EXISTS "inventory_movement_id";
    `);
  }
}
