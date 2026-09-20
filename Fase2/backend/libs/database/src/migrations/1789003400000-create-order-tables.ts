import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateOrderTables1789003400000 implements MigrationInterface {
  name = 'CreateOrderTables1789003400000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Orders table
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "orders"."orders" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "order_number" VARCHAR(32) NOT NULL UNIQUE,
        "customer_id" UUID NOT NULL REFERENCES "identity"."users"("id") ON DELETE RESTRICT,
        "channel" VARCHAR(20) NOT NULL CHECK ("channel" IN ('WEB', 'CALL_CENTER', 'STORE', 'POS')),
        "reservation_id" VARCHAR(128) NULL,
        "total_amount" NUMERIC(12,2) NOT NULL CHECK ("total_amount" >= 0),
        "total_currency" VARCHAR(3) NOT NULL DEFAULT 'GTQ',
        "status" VARCHAR(32) NOT NULL CHECK ("status" IN (
          'PENDING_PAYMENT',
          'PAYMENT_UNKNOWN',
          'PAID',
          'PENDING_FISCAL',
          'CONFIRMED',
          'PREPARING',
          'IN_TRANSIT',
          'DELIVERED',
          'CANCELED',
          'REFUNDED'
        )),
        "idempotency_key" VARCHAR(128) NULL UNIQUE,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    // 2. Order items: snapshot inmutable de los productos comprados
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "orders"."order_items" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "order_id" UUID NOT NULL REFERENCES "orders"."orders"("id") ON DELETE CASCADE,
        "sku_id" UUID NOT NULL REFERENCES "catalog"."skus"("id") ON DELETE RESTRICT,
        "sku" VARCHAR(100) NOT NULL,
        "product_name" VARCHAR(255) NOT NULL,
        "quantity" INT NOT NULL CHECK ("quantity" > 0),
        "unit_price_amount" NUMERIC(12,2) NOT NULL CHECK ("unit_price_amount" >= 0),
        "unit_price_currency" VARCHAR(3) NOT NULL DEFAULT 'GTQ',
        "subtotal_amount" NUMERIC(12,2) NOT NULL CHECK ("subtotal_amount" >= 0),
        "subtotal_currency" VARCHAR(3) NOT NULL DEFAULT 'GTQ',
        "attributes" JSONB NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    // 3. Order status history: bitácora de transiciones
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "orders"."order_status_history" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "order_id" UUID NOT NULL REFERENCES "orders"."orders"("id") ON DELETE CASCADE,
        "previous_status" VARCHAR(32) NULL,
        "new_status" VARCHAR(32) NOT NULL,
        "actor_id" VARCHAR(100) NOT NULL,
        "actor_role" VARCHAR(50) NOT NULL,
        "reason" VARCHAR(255) NULL,
        "correlation_id" VARCHAR(100) NOT NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    // Índices para consulta rápida e indexada (< 5s garantizado)
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_orders_customer_created" ON "orders"."orders"("customer_id", "created_at" DESC);
      CREATE INDEX IF NOT EXISTS "idx_orders_status" ON "orders"."orders"("status");
      CREATE INDEX IF NOT EXISTS "idx_orders_order_number" ON "orders"."orders"("order_number");
      CREATE INDEX IF NOT EXISTS "idx_order_items_order_id" ON "orders"."order_items"("order_id");
      CREATE INDEX IF NOT EXISTS "idx_order_status_history_order_id" ON "orders"."order_status_history"("order_id", "created_at" ASC);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "orders"."idx_order_status_history_order_id"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "orders"."idx_order_items_order_id"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "orders"."idx_orders_order_number"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "orders"."idx_orders_status"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "orders"."idx_orders_customer_created"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "orders"."order_status_history" CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS "orders"."order_items" CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS "orders"."orders" CASCADE`);
  }
}
