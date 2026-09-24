import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateIncidentTables1789004400000 implements MigrationInterface {
  name = 'CreateIncidentTables1789004400000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "support"."incidents" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "incident_number" VARCHAR(50) NOT NULL UNIQUE,
        "order_id" UUID NOT NULL REFERENCES "orders"."orders"("id") ON DELETE RESTRICT,
        "customer_id" UUID NOT NULL REFERENCES "identity"."users"("id") ON DELETE RESTRICT,
        "type" VARCHAR(30) NOT NULL,
        "status" VARCHAR(30) NOT NULL DEFAULT 'REPORTED',
        "reason" TEXT NOT NULL,
        "evidence_url" TEXT NULL,
        "resolution_notes" TEXT NULL,
        "refund_amount" NUMERIC(12,2) NULL,
        "refund_currency" VARCHAR(3) NOT NULL DEFAULT 'GTQ',
        "refund_payment_id" VARCHAR(100) NULL,
        "inventory_movement_id" VARCHAR(100) NULL,
        "assigned_agent_id" UUID NULL REFERENCES "identity"."users"("id") ON DELETE SET NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS "idx_incidents_order_id" ON "support"."incidents" ("order_id");
      CREATE INDEX IF NOT EXISTS "idx_incidents_customer_id" ON "support"."incidents" ("customer_id");
      CREATE INDEX IF NOT EXISTS "idx_incidents_type" ON "support"."incidents" ("type");
      CREATE INDEX IF NOT EXISTS "idx_incidents_status" ON "support"."incidents" ("status");
      CREATE INDEX IF NOT EXISTS "idx_incidents_created_at" ON "support"."incidents" ("created_at" DESC);

      CREATE TABLE IF NOT EXISTS "support"."incident_items" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "incident_id" UUID NOT NULL REFERENCES "support"."incidents"("id") ON DELETE CASCADE,
        "order_item_id" UUID NOT NULL,
        "sku_id" UUID NOT NULL,
        "sku_code" VARCHAR(100) NOT NULL,
        "product_name" VARCHAR(255) NOT NULL,
        "quantity" INTEGER NOT NULL CHECK ("quantity" > 0),
        "unit_price" NUMERIC(12,2) NOT NULL DEFAULT 0.00,
        "subtotal" NUMERIC(12,2) NOT NULL DEFAULT 0.00,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS "idx_incident_items_incident_id" ON "support"."incident_items" ("incident_id");
      CREATE INDEX IF NOT EXISTS "idx_incident_items_order_item_id" ON "support"."incident_items" ("order_item_id");
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE IF EXISTS "support"."incident_items" CASCADE;
      DROP TABLE IF EXISTS "support"."incidents" CASCADE;
    `);
  }
}
