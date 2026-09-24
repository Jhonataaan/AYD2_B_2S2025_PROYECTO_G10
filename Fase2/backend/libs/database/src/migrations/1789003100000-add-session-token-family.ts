import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSessionTokenFamily1789003100000
  implements MigrationInterface
{
  name = 'AddSessionTokenFamily1789003100000';

  async up(queryRunner: QueryRunner): Promise<void> {
    const table = await queryRunner.getTable('identity.sessions');
    if (!table) {
      return;
    }

    if (!table.findColumnByName('token_family_id')) {
      await queryRunner.query(`
        ALTER TABLE "identity"."sessions"
        ADD COLUMN "token_family_id" UUID NOT NULL DEFAULT gen_random_uuid();
      `);
    }

    const indexExists = table.indices.some(
      (index) => index.name === 'idx_sessions_token_family',
    );
    if (!indexExists) {
      await queryRunner.query(`
        CREATE INDEX "idx_sessions_token_family"
        ON "identity"."sessions" ("token_family_id");
      `);
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    const table = await queryRunner.getTable('identity.sessions');
    if (!table) {
      return;
    }

    if (table.indices.some((index) => index.name === 'idx_sessions_token_family')) {
      await queryRunner.query(
        `DROP INDEX "identity"."idx_sessions_token_family";`,
      );
    }

    if (table.findColumnByName('token_family_id')) {
      await queryRunner.query(`
        ALTER TABLE "identity"."sessions"
        DROP COLUMN "token_family_id";
      `);
    }
  }
}
