import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateErpSimulatorHistory1789005200000 implements MigrationInterface {
  public readonly name = 'CreateErpSimulatorHistory1789005200000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // El simulador conserva su propio historial; no reutiliza las tablas de ventas de la tienda.
    await queryRunner.query('CREATE SCHEMA IF NOT EXISTS "erp_simulator"');
    await queryRunner.query(`
      CREATE TABLE "erp_simulator"."customer_sales" (
        "order_id" TEXT PRIMARY KEY,
        "customer_id" TEXT NOT NULL,
        "idempotency_key" TEXT NOT NULL UNIQUE,
        "amount_minor" BIGINT NOT NULL CHECK ("amount_minor" > 0),
        "currency" VARCHAR(3) NOT NULL,
        "occurred_at" TIMESTAMPTZ NOT NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "uq_erp_simulator_sale_customer" UNIQUE ("order_id", "customer_id")
      )
    `);
    await queryRunner.query(`
      CREATE TABLE "erp_simulator"."customer_payments" (
        "order_id" TEXT PRIMARY KEY,
        "customer_id" TEXT NOT NULL,
        "idempotency_key" TEXT NOT NULL UNIQUE,
        "paid_at" TIMESTAMPTZ NOT NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "fk_erp_simulator_payment_sale"
          FOREIGN KEY ("order_id", "customer_id")
          REFERENCES "erp_simulator"."customer_sales" ("order_id", "customer_id") ON DELETE RESTRICT
      )
    `);
    await queryRunner.query('CREATE INDEX "idx_erp_simulator_sales_customer" ON "erp_simulator"."customer_sales" ("customer_id")');
    await queryRunner.query('CREATE INDEX "idx_erp_simulator_payments_customer" ON "erp_simulator"."customer_payments" ("customer_id")');
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "erp_simulator"."customer_payments"');
    await queryRunner.query('DROP TABLE "erp_simulator"."customer_sales"');
    await queryRunner.query('DROP SCHEMA "erp_simulator"');
  }
}
