import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateErpExportTables1789004300000 implements MigrationInterface {
  name = 'CreateErpExportTables1789004300000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Tabla de lotes de exportación ERP
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing"."erp_batches" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "period_start" TIMESTAMPTZ NOT NULL,
        "period_end" TIMESTAMPTZ NOT NULL,
        "format" VARCHAR(10) NOT NULL CHECK ("format" IN ('CSV', 'XML')),
        "sales_count" INT NOT NULL DEFAULT 0 CHECK ("sales_count" >= 0),
        "total_amount" NUMERIC(12,2) NOT NULL DEFAULT 0.00 CHECK ("total_amount" >= 0),
        "checksum" VARCHAR(64) NOT NULL,
        "payload_content" TEXT NOT NULL,
        "status" VARCHAR(32) NOT NULL CHECK ("status" IN ('PENDING', 'SENT', 'ACCEPTED', 'REJECTED', 'FAILED')),
        "attempts" INT NOT NULL DEFAULT 1 CHECK ("attempts" >= 0),
        "idempotency_key" VARCHAR(128) NOT NULL UNIQUE,
        "external_batch_id" VARCHAR(128) NULL,
        "ack_payload" JSONB NULL,
        "last_error_sanitized" TEXT NULL,
        "executed_at" TIMESTAMPTZ NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    // 2. Tabla detalle de ventas incluidas en el lote
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "billing"."erp_exported_sales" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "batch_id" UUID NOT NULL REFERENCES "billing"."erp_batches"("id") ON DELETE CASCADE,
        "order_id" UUID NOT NULL REFERENCES "orders"."orders"("id") ON DELETE RESTRICT,
        "amount" NUMERIC(12,2) NOT NULL CHECK ("amount" >= 0),
        "batch_status" VARCHAR(32) NOT NULL DEFAULT 'PENDING',
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    // 3. indices para optimizar consultas de operaciones y auditoria
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_erp_batches_status" 
      ON "billing"."erp_batches"("status");

      CREATE INDEX IF NOT EXISTS "idx_erp_batches_created_at" 
      ON "billing"."erp_batches"("created_at" DESC);

      CREATE INDEX IF NOT EXISTS "idx_erp_exported_sales_batch_id" 
      ON "billing"."erp_exported_sales"("batch_id");

      CREATE INDEX IF NOT EXISTS "idx_erp_exported_sales_order_id" 
      ON "billing"."erp_exported_sales"("order_id");

      -- Regla crítica: Una orden/venta solo puede tener UN lote con estado 'ACCEPTED'
      CREATE UNIQUE INDEX IF NOT EXISTS "uq_erp_exported_sales_accepted_order"
      ON "billing"."erp_exported_sales"("order_id")
      WHERE "batch_status" = 'ACCEPTED';
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "billing"."uq_erp_exported_sales_accepted_order"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "billing"."idx_erp_exported_sales_order_id"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "billing"."idx_erp_exported_sales_batch_id"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "billing"."idx_erp_batches_created_at"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "billing"."idx_erp_batches_status"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing"."erp_exported_sales" CASCADE`);
    await queryRunner.query(`DROP TABLE IF EXISTS "billing"."erp_batches" CASCADE`);
  }
}