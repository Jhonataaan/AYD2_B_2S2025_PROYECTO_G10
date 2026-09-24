import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddOutboxReprocessSupport1789003600000 implements MigrationInterface {
  public readonly name = 'AddOutboxReprocessSupport1789003600000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "integration"."outbox_jobs"
        ADD COLUMN "attempts_in_cycle" INTEGER NOT NULL DEFAULT 0;
    `);

    await queryRunner.query(`
      UPDATE "integration"."outbox_jobs"
      SET "attempts_in_cycle" = "attempt_count";

      ALTER TABLE "integration"."outbox_jobs"
        ADD CONSTRAINT "chk_outbox_jobs_attempts_in_cycle"
          CHECK ("attempts_in_cycle" >= 0);
    `);

    await queryRunner.query(`
      CREATE TABLE "integration"."outbox_job_reprocesses" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "job_id" UUID NOT NULL,
        "idempotency_key" UUID NOT NULL,
        "requested_by" UUID NOT NULL,
        "requested_at" TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
        CONSTRAINT "fk_outbox_job_reprocesses_job"
          FOREIGN KEY ("job_id")
          REFERENCES "integration"."outbox_jobs" ("id")
          ON DELETE CASCADE,
        CONSTRAINT "uq_outbox_job_reprocesses_job_key"
          UNIQUE ("job_id", "idempotency_key")
      );
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1
          FROM "integration"."outbox_job_reprocesses"
        ) THEN
          RAISE EXCEPTION
            'Cannot remove Outbox reprocess support after reprocess history exists.';
        END IF;
      END
      $$;
    `);

    await queryRunner.query(`
      DROP TABLE "integration"."outbox_job_reprocesses";
    `);

    await queryRunner.query(`
      ALTER TABLE "integration"."outbox_jobs"
        DROP CONSTRAINT "chk_outbox_jobs_attempts_in_cycle",
        DROP COLUMN "attempts_in_cycle";
    `);
  }
}
