import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateInventoryTables1789003300000 implements MigrationInterface {
  name = 'CreateInventoryTables1789003300000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Locations table. "id" is the human-readable business key
    // (STORE-01..STORE-32, DC-01, DC-02), not a surrogate UUID: every other
    // module (POS simulator, future reservations) already speaks in these
    // codes, so this avoids a pointless UUID<->code indirection.
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "inventory"."locations" (
        "id" VARCHAR(10) PRIMARY KEY,
        "name" VARCHAR(255) NOT NULL,
        "type" VARCHAR(10) NOT NULL CHECK ("type" IN ('STORE', 'DC')),
        "active" BOOLEAN NOT NULL DEFAULT true,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    // 2. Inventory balances: one row per SKU+location.
    // available = physical - reserved is enforced by CHECK, never stored.
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "inventory"."inventory_balances" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "sku_id" UUID NOT NULL REFERENCES "catalog"."skus"("id") ON DELETE RESTRICT,
        "location_id" VARCHAR(10) NOT NULL REFERENCES "inventory"."locations"("id") ON DELETE RESTRICT,
        "physical" INT NOT NULL DEFAULT 0 CHECK ("physical" >= 0),
        "reserved" INT NOT NULL DEFAULT 0 CHECK ("reserved" >= 0),
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "chk_inventory_balances_available" CHECK ("physical" >= "reserved"),
        CONSTRAINT "uq_inventory_balances_sku_location" UNIQUE ("sku_id", "location_id")
      );
    `);

    // 3. Inventory movements: append-only audit ledger. "quantity" is the
    // signed delta already applied to "physical" (negative for OUTBOUND).
    // Idempotent via a UNIQUE constraint on the client-supplied Idempotency-Key.
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "inventory"."inventory_movements" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "sku_id" UUID NOT NULL REFERENCES "catalog"."skus"("id") ON DELETE RESTRICT,
        "location_id" VARCHAR(10) NOT NULL REFERENCES "inventory"."locations"("id") ON DELETE RESTRICT,
        "type" VARCHAR(10) NOT NULL CHECK ("type" IN ('INBOUND', 'OUTBOUND', 'ADJUSTMENT')),
        "quantity" INT NOT NULL,
        "reason" VARCHAR(255) NOT NULL,
        "actor_user_id" UUID NOT NULL REFERENCES "identity"."users"("id") ON DELETE RESTRICT,
        "correlation_id" VARCHAR(100) NOT NULL,
        "idempotency_key" VARCHAR(128) NOT NULL,
        "physical_after" INT NOT NULL,
        "reserved_after" INT NOT NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "uq_inventory_movements_idempotency_key" UNIQUE ("idempotency_key"),
        CONSTRAINT "chk_inventory_movements_quantity_sign" CHECK (
          ("type" = 'INBOUND' AND "quantity" > 0) OR
          ("type" = 'OUTBOUND' AND "quantity" < 0) OR
          ("type" = 'ADJUSTMENT' AND "quantity" <> 0)
        )
      );
    `);

    // 4. Indexes for the SKU+location access patterns the endpoints need.
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_inventory_locations_type"
      ON "inventory"."locations"("type");

      CREATE INDEX IF NOT EXISTS "idx_inventory_balances_sku"
      ON "inventory"."inventory_balances"("sku_id");

      CREATE INDEX IF NOT EXISTS "idx_inventory_balances_location"
      ON "inventory"."inventory_balances"("location_id");

      CREATE INDEX IF NOT EXISTS "idx_inventory_movements_sku_location"
      ON "inventory"."inventory_movements"("sku_id", "location_id", "created_at" DESC);

      CREATE INDEX IF NOT EXISTS "idx_inventory_movements_actor"
      ON "inventory"."inventory_movements"("actor_user_id");
    `);

    // 5. Seed locations only (STORE-01..STORE-32, DC-01, DC-02). Balances
    // and movements are NOT seeded here: every balance must originate from
    // an auditable, actor-attributed movement, and no real user exists yet
    // at migration time (identity-seed runs afterwards).
    const storeValues = Array.from({ length: 32 }, (_, index) => {
      const code = `STORE-${String(index + 1).padStart(2, '0')}`;
      return `('${code}', 'Tienda ${String(index + 1).padStart(2, '0')}', 'STORE')`;
    }).join(',\n      ');

    await queryRunner.query(`
      INSERT INTO "inventory"."locations" ("id", "name", "type") VALUES
      ${storeValues},
      ('DC-01', 'Centro de Distribución Norte', 'DC'),
      ('DC-02', 'Centro de Distribución Sur', 'DC')
      ON CONFLICT ("id") DO NOTHING;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS "inventory"."inventory_movements" CASCADE;`,
    );
    await queryRunner.query(
      `DROP TABLE IF EXISTS "inventory"."inventory_balances" CASCADE;`,
    );
    await queryRunner.query(
      `DROP TABLE IF EXISTS "inventory"."locations" CASCADE;`,
    );
  }
}
