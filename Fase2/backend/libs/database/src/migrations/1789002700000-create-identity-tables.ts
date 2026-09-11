import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateIdentityTables1789002700000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE SCHEMA IF NOT EXISTS "identity";`);

    await queryRunner.query(`
      CREATE TABLE "identity"."roles" (
        "id" VARCHAR(50) PRIMARY KEY,
        "name" VARCHAR(100) NOT NULL,
        "description" TEXT NOT NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await queryRunner.query(`
      CREATE TABLE "identity"."users" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "email" VARCHAR(254) NOT NULL,
        "identifier" VARCHAR(50),
        "password_hash" TEXT NOT NULL,
        "full_name" VARCHAR(200) NOT NULL,
        "channel" VARCHAR(20) NOT NULL DEFAULT 'WEB',
        "is_active" BOOLEAN NOT NULL DEFAULT TRUE,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT "chk_users_email_normalized"
          CHECK ("email" = LOWER(BTRIM("email"))),
        CONSTRAINT "chk_users_channel"
          CHECK ("channel" IN ('WEB', 'CALL_CENTER', 'INTERNAL')),
        CONSTRAINT "chk_users_password_hash_not_blank"
          CHECK (LENGTH(BTRIM("password_hash")) > 0)
      );
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX "uq_users_email_normalized"
      ON "identity"."users" (LOWER("email"));

      CREATE UNIQUE INDEX "uq_users_identifier"
      ON "identity"."users" ("identifier")
      WHERE "identifier" IS NOT NULL;
    `);

    await queryRunner.query(`
      CREATE TABLE "identity"."customers" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "user_id" UUID NOT NULL UNIQUE
          REFERENCES "identity"."users"("id") ON DELETE CASCADE,
        "nit" VARCHAR(20) NOT NULL DEFAULT 'CF',
        "cui" VARCHAR(20),
        "phone" VARCHAR(30),
        "address" TEXT,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX "uq_customers_cui"
      ON "identity"."customers" ("cui")
      WHERE "cui" IS NOT NULL;
    `);

    await queryRunner.query(`
      CREATE TABLE "identity"."user_roles" (
        "user_id" UUID NOT NULL
          REFERENCES "identity"."users"("id") ON DELETE CASCADE,
        "role_id" VARCHAR(50) NOT NULL
          REFERENCES "identity"."roles"("id") ON DELETE RESTRICT,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY ("user_id", "role_id")
      );
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_user_roles_role_id"
      ON "identity"."user_roles" ("role_id");
    `);

    await queryRunner.query(`
      CREATE TABLE "identity"."sessions" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "user_id" UUID NOT NULL
          REFERENCES "identity"."users"("id") ON DELETE CASCADE,
        "token_family_id" UUID NOT NULL DEFAULT gen_random_uuid(),
        "refresh_token_hash" VARCHAR(128) NOT NULL UNIQUE,
        "parent_session_id" UUID
          REFERENCES "identity"."sessions"("id") ON DELETE SET NULL,
        "replaced_by_session_id" UUID
          REFERENCES "identity"."sessions"("id") ON DELETE SET NULL,
        "user_agent" TEXT,
        "ip_address" VARCHAR(64),
        "expires_at" TIMESTAMPTZ NOT NULL,
        "last_used_at" TIMESTAMPTZ,
        "revoked_at" TIMESTAMPTZ,
        "revocation_reason" VARCHAR(100),
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT "chk_sessions_expiration"
          CHECK ("expires_at" > "created_at")
      );
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_sessions_active_user"
      ON "identity"."sessions" ("user_id", "expires_at")
      WHERE "revoked_at" IS NULL;

      CREATE INDEX "idx_sessions_token_family"
      ON "identity"."sessions" ("token_family_id");
    `);

    await queryRunner.query(`
      INSERT INTO "identity"."roles" ("id", "name", "description") VALUES
        ('CLIENT', 'Cliente omnicanal', 'Compra y consulta por los canales de venta'),
        ('CALL_CENTER', 'Agente de atención telefónica', 'Atiende clientes mediante el canal telefónico'),
        ('INVENTORY', 'Operador de inventario', 'Consulta disponibilidad y registra movimientos de inventario'),
        ('LOGISTICS', 'Operador logístico', 'Prepara, despacha y entrega pedidos'),
        ('FINANCE', 'Finanzas y auditoría', 'Consulta conciliación, facturación y evidencia financiera'),
        ('ADMIN', 'Administrador técnico', 'Administra configuración técnica y simuladores');
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS "identity"."sessions" CASCADE;`,
    );
    await queryRunner.query(
      `DROP TABLE IF EXISTS "identity"."user_roles" CASCADE;`,
    );
    await queryRunner.query(
      `DROP TABLE IF EXISTS "identity"."customers" CASCADE;`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "identity"."users" CASCADE;`);
    await queryRunner.query(`DROP TABLE IF EXISTS "identity"."roles" CASCADE;`);
  }
}
