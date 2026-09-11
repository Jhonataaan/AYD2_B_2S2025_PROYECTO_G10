import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateCartTables1789002900000 implements MigrationInterface {
  name = 'CreateCartTables1789002900000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Carts Table
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "cart"."carts" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "customer_id" UUID NOT NULL REFERENCES "identity"."customers"("id") ON DELETE CASCADE,
        "status" VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
        "version" INT NOT NULL DEFAULT 1,
        "last_channel" VARCHAR(20) NOT NULL DEFAULT 'WEB',
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    // 2. Cart Items Table
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "cart"."cart_items" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "cart_id" UUID NOT NULL REFERENCES "cart"."carts"("id") ON DELETE CASCADE,
        "sku_id" UUID NOT NULL REFERENCES "catalog"."skus"("id") ON DELETE RESTRICT,
        "quantity" INT NOT NULL CHECK ("quantity" > 0),
        "unit_price_reference" NUMERIC(12, 2) NOT NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    // 3. Indexes and Unique Constraints for fast access and concurrency safety
    await queryRunner.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS "idx_carts_customer_active" 
      ON "cart"."carts"("customer_id") 
      WHERE "status" = 'ACTIVE';

      CREATE UNIQUE INDEX IF NOT EXISTS "idx_cart_items_cart_sku" 
      ON "cart"."cart_items"("cart_id", "sku_id");

      CREATE INDEX IF NOT EXISTS "idx_cart_items_cart" 
      ON "cart"."cart_items"("cart_id");
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS "cart"."cart_items" CASCADE;`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "cart"."carts" CASCADE;`);
  }
}
