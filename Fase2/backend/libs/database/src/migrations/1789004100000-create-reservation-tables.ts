import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateReservationTables1789004100000
  implements MigrationInterface
{
  name = 'CreateReservationTables1789004100000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Reservas: una fila por reserva temporal de carrito/orden. El PK es
    // UUID (no un código legible como "locations"), porque el reservationId
    // ya lo consume el frontend/checkout como token opaco, no como código de
    // negocio consultable por humanos.
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "inventory"."reservations" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "cart_id" UUID NULL,
        "customer_id" UUID NOT NULL REFERENCES "identity"."users"("id") ON DELETE RESTRICT,
        "channel" VARCHAR(20) NOT NULL CHECK ("channel" IN ('WEB', 'CALL_CENTER')),
        "status" VARCHAR(10) NOT NULL DEFAULT 'ACTIVE' CHECK ("status" IN ('ACTIVE', 'CONSUMED', 'RELEASED', 'EXPIRED')),
        "expires_at" TIMESTAMPTZ NOT NULL,
        "correlation_id" VARCHAR(100) NOT NULL,
        "idempotency_key" VARCHAR(128) NOT NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "uq_reservations_idempotency_key" UNIQUE ("idempotency_key")
      );
    `);

    // 2. Ítems de la reserva: una sola ubicación por SKU (no se fracciona
    // entre varias ubicaciones). "quantity" ya descontó "reserved" en
    // inventory_balances cuando la reserva está ACTIVE.
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "inventory"."reservation_items" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "reservation_id" UUID NOT NULL REFERENCES "inventory"."reservations"("id") ON DELETE CASCADE,
        "sku_id" UUID NOT NULL REFERENCES "catalog"."skus"("id") ON DELETE RESTRICT,
        "location_id" VARCHAR(10) NOT NULL REFERENCES "inventory"."locations"("id") ON DELETE RESTRICT,
        "quantity" INT NOT NULL CHECK ("quantity" > 0),
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "uq_reservation_items_reservation_sku" UNIQUE ("reservation_id", "sku_id")
      );
    `);

    // 3. Índices para el worker de expiración (status+expires_at) y para las
    // consultas operativas (por cliente, por SKU+ubicación).
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_reservations_status_expires"
      ON "inventory"."reservations"("status", "expires_at");

      CREATE INDEX IF NOT EXISTS "idx_reservations_customer"
      ON "inventory"."reservations"("customer_id");

      CREATE INDEX IF NOT EXISTS "idx_reservation_items_reservation"
      ON "inventory"."reservation_items"("reservation_id");

      CREATE INDEX IF NOT EXISTS "idx_reservation_items_sku_location"
      ON "inventory"."reservation_items"("sku_id", "location_id");
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS "inventory"."reservation_items" CASCADE;`,
    );
    await queryRunner.query(
      `DROP TABLE IF EXISTS "inventory"."reservations" CASCADE;`,
    );
  }
}
