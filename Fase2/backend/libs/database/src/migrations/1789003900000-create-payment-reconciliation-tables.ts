import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreatePaymentReconciliationTables1789003900000 implements MigrationInterface {
  public readonly name = 'CreatePaymentReconciliationTables1789003900000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Bitácora de conciliaciones: cada consulta a la pasarela que resuelve, o
    // intenta resolver, un cobro con resultado desconocido. Solo se inserta;
    // no guarda alias de tarjeta, llaves del proveedor ni respuestas crudas.
    await queryRunner.query(`
      CREATE TABLE "payments"."payment_reconciliations" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "payment_id" UUID NOT NULL
          REFERENCES "payments"."payments" ("id") ON DELETE RESTRICT,
        "trigger" VARCHAR(10) NOT NULL,
        "outcome" VARCHAR(20) NOT NULL,
        "previous_status" VARCHAR(20) NOT NULL,
        "new_status" VARCHAR(20) NOT NULL,
        "error_code" VARCHAR(80) NULL,
        "actor_id" UUID NULL,
        "correlation_id" VARCHAR(128) NOT NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "chk_payment_reconciliations_trigger"
          CHECK ("trigger" IN ('WORKER', 'MANUAL')),
        CONSTRAINT "chk_payment_reconciliations_outcome"
          CHECK ("outcome" IN ('APPROVED', 'REJECTED', 'STILL_UNKNOWN', 'NEEDS_REVIEW'))
      );
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_payment_reconciliations_payment_created"
        ON "payments"."payment_reconciliations" ("payment_id", "created_at" DESC);
      CREATE INDEX "idx_payment_reconciliations_created"
        ON "payments"."payment_reconciliations" ("created_at" DESC);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS "payments"."payment_reconciliations";`,
    );
  }
}
