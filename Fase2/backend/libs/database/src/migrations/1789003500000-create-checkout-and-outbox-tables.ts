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

  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // No eliminar tablas legacy del Outbox: pueden contener datos existentes.
    await queryRunner.query(`DROP TABLE IF EXISTS "orders"."order_deliveries";`);
  }
}
