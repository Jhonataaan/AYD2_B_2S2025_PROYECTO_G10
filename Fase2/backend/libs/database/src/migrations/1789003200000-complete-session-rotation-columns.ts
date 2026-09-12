import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CompleteSessionRotationColumns1789003200000
  implements MigrationInterface
{
  name = 'CompleteSessionRotationColumns1789003200000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "identity"."sessions"
        ADD COLUMN IF NOT EXISTS "token_family_id" UUID
          NOT NULL DEFAULT gen_random_uuid(),
        ADD COLUMN IF NOT EXISTS "parent_session_id" UUID
          REFERENCES "identity"."sessions"("id") ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS "replaced_by_session_id" UUID
          REFERENCES "identity"."sessions"("id") ON DELETE SET NULL,
        ADD COLUMN IF NOT EXISTS "last_used_at" TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS "revoked_at" TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS "revocation_reason" VARCHAR(100);
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_sessions_token_family"
      ON "identity"."sessions" ("token_family_id");
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX IF EXISTS "identity"."idx_sessions_token_family";
    `);
    await queryRunner.query(`
      ALTER TABLE "identity"."sessions"
        DROP COLUMN IF EXISTS "revocation_reason",
        DROP COLUMN IF EXISTS "revoked_at",
        DROP COLUMN IF EXISTS "last_used_at",
        DROP COLUMN IF EXISTS "replaced_by_session_id",
        DROP COLUMN IF EXISTS "parent_session_id",
        DROP COLUMN IF EXISTS "token_family_id";
    `);
  }
}
