import { randomBytes, scryptSync } from 'node:crypto';
import type { MigrationInterface, QueryRunner } from 'typeorm';

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derivedKey = scryptSync(password, salt, 64);
  return `${salt}:${derivedKey.toString('hex')}`;
}

export class CreateIdentityTables1789002700000 implements MigrationInterface {
  name = 'CreateIdentityTables1789002700000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "identity"."roles" (
        "id" VARCHAR(50) PRIMARY KEY,
        "name" VARCHAR(100) NOT NULL,
        "description" VARCHAR(255),
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "identity"."users" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "email" VARCHAR(255) NOT NULL UNIQUE,
        "identifier" VARCHAR(100) UNIQUE,
        "password_hash" VARCHAR(255) NOT NULL,
        "full_name" VARCHAR(255) NOT NULL,
        "is_active" BOOLEAN NOT NULL DEFAULT true,
        "channel" VARCHAR(50) NOT NULL DEFAULT 'WEB',
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "identity"."customers" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "user_id" UUID NOT NULL UNIQUE REFERENCES "identity"."users"("id") ON DELETE CASCADE,
        "nit" VARCHAR(50) DEFAULT 'CF',
        "cui" VARCHAR(50),
        "phone" VARCHAR(50),
        "address" TEXT,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "identity"."user_roles" (
        "user_id" UUID NOT NULL REFERENCES "identity"."users"("id") ON DELETE CASCADE,
        "role_id" VARCHAR(50) NOT NULL REFERENCES "identity"."roles"("id") ON DELETE CASCADE,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY ("user_id", "role_id")
      );
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "identity"."sessions" (
        "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        "user_id" UUID NOT NULL REFERENCES "identity"."users"("id") ON DELETE CASCADE,
        "refresh_token_hash" VARCHAR(255) NOT NULL,
        "user_agent" VARCHAR(255),
        "ip_address" VARCHAR(100),
        "expires_at" TIMESTAMPTZ NOT NULL,
        "revoked_at" TIMESTAMPTZ,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "idx_sessions_user_id" ON "identity"."sessions"("user_id");
      CREATE INDEX IF NOT EXISTS "idx_sessions_refresh_hash" ON "identity"."sessions"("refresh_token_hash");
    `);

    // Insert Roles
    const roles = [
      { id: 'CLIENT', name: 'Cliente Omnicanal', description: 'Acceso a catálogo, carrito y compras' },
      { id: 'CALL_CENTER', name: 'Atención Telefónica', description: 'Gestión de clientes y pedidos por canal telefónico' },
      { id: 'LOGISTICS', name: 'Inventario y Logística', description: 'Operación de stock y despachos' },
      { id: 'FINANCE', name: 'Finanzas y Auditoría', description: 'Consulta de auditoría y conciliación fiscal' },
      { id: 'ADMIN', name: 'Administrador Técnico', description: 'Control de simuladores e infraestructura' },
    ];

    for (const r of roles) {
      await queryRunner.query(
        `INSERT INTO "identity"."roles" ("id", "name", "description") VALUES ($1, $2, $3) ON CONFLICT ("id") DO NOTHING;`,
        [r.id, r.name, r.description],
      );
    }

    // Insert Seed Users
    const defaultPassword = 'MegaStore2026!';
    const passwordHash = hashPassword(defaultPassword);

    const seedUsers = [
      {
        email: 'cliente@megastore.com',
        identifier: '202010001',
        fullName: 'Ana Morales',
        channel: 'WEB',
        role: 'CLIENT',
        customer: { nit: '1234567-8', cui: '2987654320101', phone: '+502 5555-1234', address: 'Zona 10, Ciudad de Guatemala' },
      },
      {
        email: 'cliente2@megastore.com',
        identifier: '202010002',
        fullName: 'Carlos Rodríguez',
        channel: 'WEB',
        role: 'CLIENT',
        customer: { nit: '8765432-1', cui: '1987654320101', phone: '+502 5555-5678', address: 'Zona 14, Ciudad de Guatemala' },
      },
      {
        email: 'atencion@megastore.com',
        identifier: '202010003',
        fullName: 'Soporte Call Center',
        channel: 'CALL_CENTER',
        role: 'CALL_CENTER',
      },
      {
        email: 'logistica@megastore.com',
        identifier: '202010004',
        fullName: 'Operador Logística e Inventario',
        channel: 'INTERNAL',
        role: 'LOGISTICS',
      },
      {
        email: 'finanzas@megastore.com',
        identifier: '202010005',
        fullName: 'Auditor Financiero',
        channel: 'INTERNAL',
        role: 'FINANCE',
      },
      {
        email: 'admin@megastore.com',
        identifier: '202010006',
        fullName: 'Administrador Técnico',
        channel: 'INTERNAL',
        role: 'ADMIN',
      },
    ];

    for (const u of seedUsers) {
      const userResult = await queryRunner.query(
        `INSERT INTO "identity"."users" ("email", "identifier", "password_hash", "full_name", "channel")
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT ("email") DO UPDATE SET "password_hash" = EXCLUDED."password_hash", "full_name" = EXCLUDED."full_name", "identifier" = EXCLUDED."identifier"
         RETURNING "id";`,
        [u.email, u.identifier, passwordHash, u.fullName, u.channel],
      );

      const userId = userResult[0].id;

      await queryRunner.query(
        `INSERT INTO "identity"."user_roles" ("user_id", "role_id")
         VALUES ($1, $2)
         ON CONFLICT ("user_id", "role_id") DO NOTHING;`,
        [userId, u.role],
      );

      if (u.customer) {
        await queryRunner.query(
          `INSERT INTO "identity"."customers" ("user_id", "nit", "cui", "phone", "address")
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT ("user_id") DO UPDATE SET "nit" = EXCLUDED."nit", "cui" = EXCLUDED."cui", "phone" = EXCLUDED."phone", "address" = EXCLUDED."address";`,
          [userId, u.customer.nit, u.customer.cui, u.customer.phone, u.customer.address],
        );
      }
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "identity"."sessions" CASCADE;`);
    await queryRunner.query(`DROP TABLE IF EXISTS "identity"."user_roles" CASCADE;`);
    await queryRunner.query(`DROP TABLE IF EXISTS "identity"."customers" CASCADE;`);
    await queryRunner.query(`DROP TABLE IF EXISTS "identity"."users" CASCADE;`);
    await queryRunner.query(`DROP TABLE IF EXISTS "identity"."roles" CASCADE;`);
  }
}
