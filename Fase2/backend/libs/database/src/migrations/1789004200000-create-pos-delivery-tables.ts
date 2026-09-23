import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreatePosDeliveryTables1789004200000
  implements MigrationInterface
{
  name = 'CreatePosDeliveryTables1789004200000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Entrega de eventos de inventario hacia el POS Simulator (SGO2-10) por
    // tienda. Deliberadamente delgada: "status"/"attempts"/"next_attempt_at"/
    // "last_error_sanitized" ya viven en integration.outbox_jobs (una sola
    // fuente de verdad, se leen con JOIN por outbox_job_id); esta tabla solo
    // guarda lo que el Outbox no modela (ack del simulador, referencias de
    // negocio a la tienda/SKU/movimiento).
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "inventory"."pos_deliveries" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "event_id" VARCHAR(100) NOT NULL,
        "store_id" VARCHAR(10) NOT NULL REFERENCES "inventory"."locations"("id") ON DELETE RESTRICT,
        "movement_id" UUID NULL REFERENCES "inventory"."inventory_movements"("id") ON DELETE SET NULL,
        "sku_id" UUID NULL REFERENCES "catalog"."skus"("id") ON DELETE SET NULL,
        "outbox_job_id" UUID NOT NULL,
        "payload_version" SMALLINT NOT NULL DEFAULT 1,
        "ack" BOOLEAN NOT NULL DEFAULT false,
        "acked_at" TIMESTAMPTZ NULL,
        "correlation_id" VARCHAR(100) NOT NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "uq_pos_deliveries_event_store" UNIQUE ("event_id", "store_id")
      );
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_pos_deliveries_store"
      ON "inventory"."pos_deliveries"("store_id");

      CREATE INDEX IF NOT EXISTS "idx_pos_deliveries_sku"
      ON "inventory"."pos_deliveries"("sku_id");

      CREATE INDEX IF NOT EXISTS "idx_pos_deliveries_outbox_job"
      ON "inventory"."pos_deliveries"("outbox_job_id");

      CREATE INDEX IF NOT EXISTS "idx_pos_deliveries_movement"
      ON "inventory"."pos_deliveries"("movement_id");
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS "inventory"."pos_deliveries" CASCADE;`,
    );
  }
}
