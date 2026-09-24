import type { MigrationInterface, QueryRunner } from 'typeorm';

export class UpgradeOutboxEventsToJobs1789003500000 implements MigrationInterface {
  name = 'UpgradeOutboxEventsToJobs1789003500000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // The previous schema has no attempt history or lease owner token. Refuse
    // to silently discard in-flight or potentially unsanitized legacy state.
    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1
          FROM "integration"."outbox_events"
          WHERE "status" = 'PROCESSING'
            OR "claimed_at" IS NOT NULL
            OR "claim_expires_at" IS NOT NULL
        ) THEN
          RAISE EXCEPTION
            'Cannot upgrade outbox_events while jobs are claimed; drain or resolve them first.';
        END IF;

        IF EXISTS (
          SELECT 1
          FROM "integration"."outbox_events"
          WHERE "last_error" IS NOT NULL
        ) THEN
          RAISE EXCEPTION
            'Cannot upgrade outbox_events with legacy errors; sanitize or resolve them first.';
        END IF;

        IF EXISTS (
          SELECT 1
          FROM "integration"."outbox_events"
          WHERE ("status" = 'DONE') <> ("processed_at" IS NOT NULL)
        ) THEN
          RAISE EXCEPTION
            'Cannot upgrade outbox_events with inconsistent processed_at state.';
        END IF;
      END
      $$;
    `);

    await queryRunner.query(`
      DROP INDEX IF EXISTS "integration"."idx_outbox_events_ready";
      DROP INDEX IF EXISTS "integration"."idx_outbox_events_status_created";
      DROP INDEX IF EXISTS "integration"."idx_outbox_events_aggregate";

      ALTER TABLE "integration"."outbox_events"
        DROP CONSTRAINT IF EXISTS "chk_outbox_events_event_type_not_blank",
        DROP CONSTRAINT IF EXISTS "chk_outbox_events_aggregate_type_not_blank",
        DROP CONSTRAINT IF EXISTS "chk_outbox_events_aggregate_id_not_blank",
        DROP CONSTRAINT IF EXISTS "chk_outbox_events_payload_object",
        DROP CONSTRAINT IF EXISTS "chk_outbox_events_status",
        DROP CONSTRAINT IF EXISTS "chk_outbox_events_attempt_count";
    `);

    await queryRunner.query(`
      ALTER TABLE "integration"."outbox_events"
        RENAME TO "outbox_jobs";

      ALTER TABLE "integration"."outbox_jobs"
        RENAME COLUMN "event_type" TO "job_type";
      ALTER TABLE "integration"."outbox_jobs"
        RENAME COLUMN "claim_expires_at" TO "lease_expires_at";
      ALTER TABLE "integration"."outbox_jobs"
        RENAME COLUMN "last_error" TO "last_error_sanitized";

      ALTER TABLE "integration"."outbox_jobs"
        ADD COLUMN "payload_version" SMALLINT NOT NULL DEFAULT 1,
        ADD COLUMN "deduplication_key" VARCHAR(200),
        ADD COLUMN "lease_token" UUID;

      UPDATE "integration"."outbox_jobs"
      SET "deduplication_key" = "id"::text;

      ALTER TABLE "integration"."outbox_jobs"
        ALTER COLUMN "payload_version" DROP DEFAULT,
        ALTER COLUMN "deduplication_key" SET NOT NULL,
        ALTER COLUMN "status" TYPE VARCHAR(24),
        DROP COLUMN "claimed_at";

      UPDATE "integration"."outbox_jobs"
      SET "status" = CASE "status"
        WHEN 'RETRY' THEN 'RETRY_SCHEDULED'
        WHEN 'DONE' THEN 'SUCCESS'
        WHEN 'DEAD' THEN 'DEAD_LETTER'
        ELSE "status"
      END;
    `);

    await queryRunner.query(`
      ALTER TABLE "integration"."outbox_jobs"
        ADD CONSTRAINT "chk_outbox_jobs_job_type_not_blank"
          CHECK (length(btrim("job_type")) > 0),
        ADD CONSTRAINT "chk_outbox_jobs_aggregate_type_not_blank"
          CHECK (length(btrim("aggregate_type")) > 0),
        ADD CONSTRAINT "chk_outbox_jobs_aggregate_id_not_blank"
          CHECK (length(btrim("aggregate_id")) > 0),
        ADD CONSTRAINT "chk_outbox_jobs_payload_version"
          CHECK ("payload_version" > 0),
        ADD CONSTRAINT "chk_outbox_jobs_payload_object"
          CHECK (jsonb_typeof("payload") = 'object'),
        ADD CONSTRAINT "chk_outbox_jobs_deduplication_key_not_blank"
          CHECK (length(btrim("deduplication_key")) > 0),
        ADD CONSTRAINT "chk_outbox_jobs_status"
          CHECK ("status" IN (
            'PENDING', 'PROCESSING', 'RETRY_SCHEDULED', 'SUCCESS', 'DEAD_LETTER'
          )),
        ADD CONSTRAINT "chk_outbox_jobs_attempt_count"
          CHECK ("attempt_count" >= 0),
        ADD CONSTRAINT "chk_outbox_jobs_lease_state"
          CHECK (
            ("status" = 'PROCESSING' AND "lease_token" IS NOT NULL AND "lease_expires_at" IS NOT NULL)
            OR ("status" <> 'PROCESSING' AND "lease_token" IS NULL AND "lease_expires_at" IS NULL)
          ),
        ADD CONSTRAINT "chk_outbox_jobs_processed_at_state"
          CHECK (("status" = 'SUCCESS') = ("processed_at" IS NOT NULL));
    `);

    await queryRunner.query(`
      CREATE TABLE "integration"."outbox_job_attempts" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "job_id" UUID NOT NULL,
        "attempt_number" INTEGER NOT NULL,
        "status" VARCHAR(24) NOT NULL DEFAULT 'PROCESSING',
        "started_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "finished_at" TIMESTAMPTZ,
        "error_sanitized" TEXT,
        CONSTRAINT "fk_outbox_job_attempts_job"
          FOREIGN KEY ("job_id")
          REFERENCES "integration"."outbox_jobs" ("id")
          ON DELETE CASCADE,
        CONSTRAINT "uq_outbox_job_attempts_job_number"
          UNIQUE ("job_id", "attempt_number"),
        CONSTRAINT "chk_outbox_job_attempts_number"
          CHECK ("attempt_number" > 0),
        CONSTRAINT "chk_outbox_job_attempts_status"
          CHECK ("status" IN (
            'PROCESSING', 'SUCCESS', 'RETRY_SCHEDULED', 'DEAD_LETTER', 'LEASE_EXPIRED'
          )),
        CONSTRAINT "chk_outbox_job_attempts_finished_at_state"
          CHECK (
            ("status" = 'PROCESSING' AND "finished_at" IS NULL)
            OR ("status" <> 'PROCESSING' AND "finished_at" IS NOT NULL)
          )
      );
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_outbox_jobs_ready"
      ON "integration"."outbox_jobs" ("next_attempt_at", "created_at")
      WHERE "status" IN ('PENDING', 'RETRY_SCHEDULED');

      CREATE INDEX "idx_outbox_jobs_expired_lease"
      ON "integration"."outbox_jobs" ("lease_expires_at")
      WHERE "status" = 'PROCESSING';

      CREATE INDEX "idx_outbox_jobs_status_created"
      ON "integration"."outbox_jobs" ("status", "created_at" DESC, "id" DESC);

      CREATE INDEX "idx_outbox_jobs_job_type_created"
      ON "integration"."outbox_jobs" ("job_type", "created_at" DESC, "id" DESC);

      CREATE INDEX "idx_outbox_jobs_aggregate_id_created"
      ON "integration"."outbox_jobs" ("aggregate_id", "created_at" DESC, "id" DESC);

      CREATE INDEX "idx_outbox_jobs_aggregate"
      ON "integration"."outbox_jobs" ("aggregate_type", "aggregate_id", "created_at" DESC);

      CREATE UNIQUE INDEX "idx_outbox_jobs_deduplication"
      ON "integration"."outbox_jobs" ("job_type", "deduplication_key");
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM "integration"."outbox_jobs" LIMIT 1)
          OR EXISTS (
            SELECT 1 FROM "integration"."outbox_job_attempts" LIMIT 1
          ) THEN
          RAISE EXCEPTION
            'Cannot downgrade Outbox jobs while jobs or attempt history exist; preserve them before rollback.';
        END IF;

      END
      $$;
    `);

    await queryRunner.query(`
      DROP INDEX IF EXISTS "integration"."idx_outbox_jobs_ready";
      DROP INDEX IF EXISTS "integration"."idx_outbox_jobs_expired_lease";
      DROP INDEX IF EXISTS "integration"."idx_outbox_jobs_status_created";
      DROP INDEX IF EXISTS "integration"."idx_outbox_jobs_job_type_created";
      DROP INDEX IF EXISTS "integration"."idx_outbox_jobs_aggregate_id_created";
      DROP INDEX IF EXISTS "integration"."idx_outbox_jobs_aggregate";
      DROP INDEX IF EXISTS "integration"."idx_outbox_jobs_deduplication";
      DROP TABLE "integration"."outbox_job_attempts";
    `);

    await queryRunner.query(`
      ALTER TABLE "integration"."outbox_jobs"
        DROP CONSTRAINT "chk_outbox_jobs_job_type_not_blank",
        DROP CONSTRAINT "chk_outbox_jobs_aggregate_type_not_blank",
        DROP CONSTRAINT "chk_outbox_jobs_aggregate_id_not_blank",
        DROP CONSTRAINT "chk_outbox_jobs_payload_version",
        DROP CONSTRAINT "chk_outbox_jobs_payload_object",
        DROP CONSTRAINT "chk_outbox_jobs_deduplication_key_not_blank",
        DROP CONSTRAINT "chk_outbox_jobs_status",
        DROP CONSTRAINT "chk_outbox_jobs_attempt_count",
        DROP CONSTRAINT "chk_outbox_jobs_lease_state",
        DROP CONSTRAINT "chk_outbox_jobs_processed_at_state";

      UPDATE "integration"."outbox_jobs"
      SET "status" = CASE "status"
        WHEN 'RETRY_SCHEDULED' THEN 'RETRY'
        WHEN 'SUCCESS' THEN 'DONE'
        WHEN 'DEAD_LETTER' THEN 'DEAD'
        ELSE "status"
      END;

      ALTER TABLE "integration"."outbox_jobs"
        ADD COLUMN "claimed_at" TIMESTAMPTZ,
        DROP COLUMN "payload_version",
        DROP COLUMN "deduplication_key",
        DROP COLUMN "lease_token",
        RENAME COLUMN "job_type" TO "event_type",
        RENAME COLUMN "lease_expires_at" TO "claim_expires_at",
        RENAME COLUMN "last_error_sanitized" TO "last_error",
        ALTER COLUMN "status" TYPE VARCHAR(16);

      ALTER TABLE "integration"."outbox_jobs"
        RENAME TO "outbox_events";
    `);

    await queryRunner.query(`
      ALTER TABLE "integration"."outbox_events"
        ADD CONSTRAINT "chk_outbox_events_event_type_not_blank"
          CHECK (length(btrim("event_type")) > 0),
        ADD CONSTRAINT "chk_outbox_events_aggregate_type_not_blank"
          CHECK (length(btrim("aggregate_type")) > 0),
        ADD CONSTRAINT "chk_outbox_events_aggregate_id_not_blank"
          CHECK (length(btrim("aggregate_id")) > 0),
        ADD CONSTRAINT "chk_outbox_events_payload_object"
          CHECK (jsonb_typeof("payload") = 'object'),
        ADD CONSTRAINT "chk_outbox_events_status"
          CHECK ("status" IN ('PENDING', 'PROCESSING', 'RETRY', 'DONE', 'DEAD')),
        ADD CONSTRAINT "chk_outbox_events_attempt_count"
          CHECK ("attempt_count" >= 0);

      CREATE INDEX "idx_outbox_events_ready"
      ON "integration"."outbox_events" ("next_attempt_at", "created_at")
      WHERE "status" IN ('PENDING', 'RETRY');

      CREATE INDEX "idx_outbox_events_status_created"
      ON "integration"."outbox_events" ("status", "created_at" DESC);

      CREATE INDEX "idx_outbox_events_aggregate"
      ON "integration"."outbox_events" ("aggregate_type", "aggregate_id", "created_at" DESC);
    `);
  }
}
