import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateNotificationTables1789003700000 implements MigrationInterface {
  public readonly name = 'CreateNotificationTables1789003700000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE SCHEMA IF NOT EXISTS "notifications";`);

    await queryRunner.query(`
      CREATE TABLE "notifications"."notification_preferences" (
        "user_id" UUID NOT NULL
          REFERENCES "identity"."users" ("id") ON DELETE CASCADE,
        "channel" VARCHAR(16) NOT NULL,
        "enabled" BOOLEAN NOT NULL,
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
        CONSTRAINT "pk_notification_preferences"
          PRIMARY KEY ("user_id", "channel"),
        CONSTRAINT "chk_notification_preferences_channel"
          CHECK ("channel" IN ('EMAIL', 'SMS', 'PUSH'))
      );
    `);

    // Se guarda únicamente metadata sanitizada; nunca destinatarios ni cuerpos.
    await queryRunner.query(`
      CREATE TABLE "notifications"."notification_history" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "user_id" UUID NOT NULL
          REFERENCES "identity"."users" ("id") ON DELETE CASCADE,
        "order_id" UUID NULL
          REFERENCES "orders"."orders" ("id") ON DELETE SET NULL,
        "outbox_job_id" UUID NULL
          REFERENCES "integration"."outbox_jobs" ("id") ON DELETE SET NULL,
        "deduplication_key" VARCHAR(200) NOT NULL UNIQUE,
        "event_type" VARCHAR(160) NOT NULL,
        "channel" VARCHAR(16) NOT NULL,
        "status" VARCHAR(16) NOT NULL DEFAULT 'PENDING',
        "payload_version" SMALLINT NOT NULL,
        "attempt_count" INTEGER NOT NULL DEFAULT 0,
        "sanitized_error_code" VARCHAR(80) NULL,
        "correlation_id" VARCHAR(128) NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
        "sent_at" TIMESTAMPTZ NULL,
        CONSTRAINT "chk_notification_history_channel"
          CHECK ("channel" IN ('EMAIL', 'SMS', 'PUSH')),
        CONSTRAINT "chk_notification_history_status"
          CHECK ("status" IN ('PENDING', 'SENT', 'FAILED')),
        CONSTRAINT "chk_notification_history_payload_version"
          CHECK ("payload_version" > 0),
        CONSTRAINT "chk_notification_history_attempt_count"
          CHECK ("attempt_count" >= 0)
      );
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_notification_history_user_created"
        ON "notifications"."notification_history" ("user_id", "created_at" DESC, "id" DESC);
      CREATE INDEX "idx_notification_history_order_created"
        ON "notifications"."notification_history" ("order_id", "created_at" DESC)
        WHERE "order_id" IS NOT NULL;
      CREATE UNIQUE INDEX "uq_notification_history_job_user_channel"
        ON "notifications"."notification_history" ("outbox_job_id", "user_id", "channel")
        WHERE "outbox_job_id" IS NOT NULL;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS "notifications"."notification_history";`,
    );
    await queryRunner.query(
      `DROP TABLE IF EXISTS "notifications"."notification_preferences";`,
    );
    await queryRunner.query(`DROP SCHEMA IF EXISTS "notifications";`);
  }
}
