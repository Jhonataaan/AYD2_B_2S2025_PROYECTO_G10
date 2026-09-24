import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateShipmentTables1789004400000 implements MigrationInterface {
  public readonly name = 'CreateShipmentTables1789004400000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE SCHEMA IF NOT EXISTS "logistics";`);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "logistics"."shipments" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "order_id" UUID NOT NULL REFERENCES "orders"."orders" ("id") ON DELETE RESTRICT,
        "origin_location_id" VARCHAR(10) NOT NULL REFERENCES "inventory"."locations" ("id") ON DELETE RESTRICT,
        "method" VARCHAR(20) NOT NULL CHECK ("method" IN ('DELIVERY', 'PICKUP')),
        "tracking_number" VARCHAR(100) NULL,
        "external_shipment_id" VARCHAR(100) NULL,
        "status" VARCHAR(30) NOT NULL DEFAULT 'GUIDE_PENDING' CHECK (
          "status" IN ('GUIDE_PENDING', 'PREPARING', 'IN_TRANSIT', 'DELIVERED', 'INCIDENT')
        ),
        "recipient_name" VARCHAR(255) NOT NULL,
        "shipping_address" TEXT NOT NULL,
        "phone" VARCHAR(50) NOT NULL,
        "metadata" JSONB NOT NULL DEFAULT '{}',
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );

      CREATE INDEX IF NOT EXISTS "idx_shipments_order_id" ON "logistics"."shipments" ("order_id");
      CREATE INDEX IF NOT EXISTS "idx_shipments_status" ON "logistics"."shipments" ("status");
      CREATE INDEX IF NOT EXISTS "idx_shipments_tracking_number" ON "logistics"."shipments" ("tracking_number");
      CREATE INDEX IF NOT EXISTS "idx_shipments_created_at" ON "logistics"."shipments" ("created_at");
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "logistics"."shipment_items" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "shipment_id" UUID NOT NULL REFERENCES "logistics"."shipments" ("id") ON DELETE CASCADE,
        "order_item_id" UUID NULL,
        "sku_id" UUID NOT NULL,
        "sku_code" VARCHAR(100) NOT NULL,
        "quantity" INT NOT NULL CHECK ("quantity" > 0),
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );

      CREATE INDEX IF NOT EXISTS "idx_shipment_items_shipment_id" ON "logistics"."shipment_items" ("shipment_id");
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "logistics"."tracking_events" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "shipment_id" UUID NOT NULL REFERENCES "logistics"."shipments" ("id") ON DELETE CASCADE,
        "event_id" VARCHAR(150) NOT NULL,
        "status" VARCHAR(30) NOT NULL,
        "location" VARCHAR(255) NULL,
        "description" TEXT NOT NULL,
        "timestamp" TIMESTAMPTZ NOT NULL,
        "raw_payload" JSONB NOT NULL DEFAULT '{}',
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "uq_tracking_events_event_id" UNIQUE ("event_id")
      );

      CREATE INDEX IF NOT EXISTS "idx_tracking_events_shipment_id" ON "logistics"."tracking_events" ("shipment_id");
      CREATE INDEX IF NOT EXISTS "idx_tracking_events_timestamp" ON "logistics"."tracking_events" ("timestamp");
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "logistics"."tracking_events";`);
    await queryRunner.query(`DROP TABLE IF EXISTS "logistics"."shipment_items";`);
    await queryRunner.query(`DROP TABLE IF EXISTS "logistics"."shipments";`);
  }
}
