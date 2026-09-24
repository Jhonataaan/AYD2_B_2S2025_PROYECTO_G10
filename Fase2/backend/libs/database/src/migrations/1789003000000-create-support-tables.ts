import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateSupportTables1789003000000 implements MigrationInterface {
  name = 'CreateSupportTables1789003000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Ensure support schema exists
    await queryRunner.query(`CREATE SCHEMA IF NOT EXISTS "support";`);

    // 2. Support Sessions Table (Context of Call Center assistance)
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "support"."support_sessions" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "agent_id" UUID NOT NULL REFERENCES "identity"."users"("id") ON DELETE RESTRICT,
        "customer_id" UUID NOT NULL REFERENCES "identity"."customers"("id") ON DELETE CASCADE,
        "channel" VARCHAR(20) NOT NULL DEFAULT 'CALL_CENTER',
        "status" VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
        "correlation_id" VARCHAR(100) NOT NULL,
        "notes" TEXT,
        "started_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "ended_at" TIMESTAMPTZ,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    // 3. Support Audit Logs Table (Immutable log of actions)
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "support"."audit_logs" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "session_id" UUID REFERENCES "support"."support_sessions"("id") ON DELETE SET NULL,
        "actor_user_id" UUID NOT NULL REFERENCES "identity"."users"("id") ON DELETE RESTRICT,
        "subject_customer_id" UUID NOT NULL REFERENCES "identity"."customers"("id") ON DELETE CASCADE,
        "channel" VARCHAR(20) NOT NULL DEFAULT 'CALL_CENTER',
        "action" VARCHAR(50) NOT NULL,
        "correlation_id" VARCHAR(100),
        "metadata" JSONB NOT NULL DEFAULT '{}'::jsonb,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    // 4. Indexes for rapid lookups and query efficiency
    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_support_sessions_agent" 
      ON "support"."support_sessions"("agent_id", "status");

      CREATE INDEX IF NOT EXISTS "idx_support_sessions_customer" 
      ON "support"."support_sessions"("customer_id");

      CREATE INDEX IF NOT EXISTS "idx_support_audit_customer" 
      ON "support"."audit_logs"("subject_customer_id");

      CREATE INDEX IF NOT EXISTS "idx_support_audit_actor" 
      ON "support"."audit_logs"("actor_user_id");

      CREATE INDEX IF NOT EXISTS "idx_support_audit_correlation" 
      ON "support"."audit_logs"("correlation_id");
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS "support"."audit_logs" CASCADE;`,
    );
    await queryRunner.query(
      `DROP TABLE IF EXISTS "support"."support_sessions" CASCADE;`,
    );
  }
}
