import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateCheckoutAndOutboxTables1789003500000
  implements MigrationInterface
{
  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Crear tabla orders.order_deliveries
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "orders"."order_deliveries" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "order_id" UUID NOT NULL REFERENCES "orders"."orders"("id") ON DELETE CASCADE,
        "method" VARCHAR(20) NOT NULL CHECK ("method" IN ('HOME_DELIVERY', 'STORE_PICKUP')),
        "recipient_name" VARCHAR(200) NULL,
        "phone" VARCHAR(50) NULL,
        "address_line" TEXT NULL,
        "city" VARCHAR(100) NULL,
        "department" VARCHAR(100) NULL,
        "store_location_id" VARCHAR(10) NULL REFERENCES "inventory"."locations"("id") ON DELETE RESTRICT,
        "notes" TEXT NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );

      CREATE INDEX IF NOT EXISTS "idx_order_deliveries_order"
        ON "orders"."order_deliveries" ("order_id");
    `);

    // 2. Crear tabla integration.outbox_messages
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "integration"."outbox_messages" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "aggregate_type" VARCHAR(50) NOT NULL,
        "aggregate_id" VARCHAR(100) NOT NULL,
        "event_type" VARCHAR(100) NOT NULL,
        "payload" JSONB NOT NULL,
        "status" VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK ("status" IN ('PENDING', 'PROCESSED', 'FAILED')),
        "correlation_id" VARCHAR(100) NOT NULL,
        "retry_count" INT NOT NULL DEFAULT 0,
        "error_message" TEXT NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "processed_at" TIMESTAMPTZ NULL
      );

      CREATE INDEX IF NOT EXISTS "idx_outbox_messages_status_created"
        ON "integration"."outbox_messages" ("status", "created_at" ASC);

      CREATE INDEX IF NOT EXISTS "idx_outbox_messages_aggregate"
        ON "integration"."outbox_messages" ("aggregate_type", "aggregate_id");
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE IF EXISTS "integration"."outbox_messages";
      DROP TABLE IF EXISTS "orders"."order_deliveries";
    `);
  }
}
