import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateOutboxEvents1789003400000 implements MigrationInterface {
  name = 'CreateOutboxEvents1789003400000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "integration"."outbox_events" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "event_type" VARCHAR(160) NOT NULL,
        "aggregate_type" VARCHAR(100) NOT NULL,
        "aggregate_id" VARCHAR(128) NOT NULL,
        "payload" JSONB NOT NULL,
        "correlation_id" VARCHAR(128),
        "status" VARCHAR(16) NOT NULL DEFAULT 'PENDING',
        "attempt_count" INTEGER NOT NULL DEFAULT 0,
        "next_attempt_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "claimed_at" TIMESTAMPTZ,
        "claim_expires_at" TIMESTAMPTZ,
        "last_error" TEXT,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "processed_at" TIMESTAMPTZ,
        CONSTRAINT "chk_outbox_events_event_type_not_blank"
          CHECK (length(btrim("event_type")) > 0),
        CONSTRAINT "chk_outbox_events_aggregate_type_not_blank"
          CHECK (length(btrim("aggregate_type")) > 0),
        CONSTRAINT "chk_outbox_events_aggregate_id_not_blank"
          CHECK (length(btrim("aggregate_id")) > 0),
        CONSTRAINT "chk_outbox_events_payload_object"
          CHECK (jsonb_typeof("payload") = 'object'),
        CONSTRAINT "chk_outbox_events_status"
          CHECK ("status" IN ('PENDING', 'PROCESSING', 'RETRY', 'DONE', 'DEAD')),
        CONSTRAINT "chk_outbox_events_attempt_count"
          CHECK ("attempt_count" >= 0)
      );
    `);

    // Event ID stays stable across retries and can be forwarded as the
    // idempotency key to an external adapter by the worker.
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_outbox_events_ready"
      ON "integration"."outbox_events" ("next_attempt_at", "created_at")
      WHERE "status" IN ('PENDING', 'RETRY');
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_outbox_events_status_created"
      ON "integration"."outbox_events" ("status", "created_at" DESC);
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_outbox_events_aggregate"
      ON "integration"."outbox_events" ("aggregate_type", "aggregate_id", "created_at" DESC);
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS "integration"."outbox_events";`,
    );
  }
}
