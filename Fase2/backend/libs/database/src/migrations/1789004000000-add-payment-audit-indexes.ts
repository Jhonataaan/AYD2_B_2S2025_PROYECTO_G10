import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Índices para la auditoría fiscal de Finanzas (SGO2-21): consultas por fecha,
 * canal y resultado sobre todos los intentos de cobro, no solo por orden. La
 * bitácora reutiliza `payments.payment_attempts` (append-only en la práctica:
 * ningún código actualiza un intento una vez que sale de PENDING/UNKNOWN), sin
 * duplicar datos en una tabla paralela.
 */
export class AddPaymentAuditIndexes1789004000000 implements MigrationInterface {
  public readonly name = 'AddPaymentAuditIndexes1789004000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE INDEX "idx_payment_attempts_started_at"
        ON "payments"."payment_attempts" ("started_at" DESC);
      CREATE INDEX "idx_payment_attempts_channel_started"
        ON "payments"."payment_attempts" ("channel", "started_at" DESC);
      CREATE INDEX "idx_payment_attempts_status_started"
        ON "payments"."payment_attempts" ("status", "started_at" DESC);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX IF EXISTS "payments"."idx_payment_attempts_status_started";
      DROP INDEX IF EXISTS "payments"."idx_payment_attempts_channel_started";
      DROP INDEX IF EXISTS "payments"."idx_payment_attempts_started_at";
    `);
  }
}
