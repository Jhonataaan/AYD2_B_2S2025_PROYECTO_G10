import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { ValidationPipe } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import { DataSource } from 'typeorm';
import type { RoleName } from '@sgo/contracts';
import { createDatabaseOptions } from '@sgo/database';
import { PasswordHasher } from '@sgo/security';
import { AppModule } from '../../../src/app.module.js';
import { AccessTokenService } from '../../../src/auth/infrastructure/security/access-token.service.js';

/**
 * Solo corre en `backend-tests`: exige la base descartable dedicada, igual
 * que el resto de la suite e2e contra PostgreSQL/PayKlik reales.
 */
export function requiresSecurityE2eEnvironment(): void {
  if (
    process.env.DB_HOST !== 'postgres-outbox-test' ||
    process.env.DB_NAME !== 'sgo_outbox_test' ||
    process.env.DB_USER !== 'sgo_test'
  ) {
    throw new Error(
      'Se rechaza la suite de seguridad sin la base dedicada postgres-outbox-test.',
    );
  }
}

export interface SecurityTestUser {
  id: string;
  email: string;
  fullName: string;
  roles: RoleName[];
  channel: 'WEB' | 'CALL_CENTER' | 'INTERNAL';
  customerId?: string;
  /** Access token JWT listo para `Authorization: Bearer <token>`. */
  token: string;
}

export interface SecurityTestContext {
  app: INestApplication;
  dataSource: DataSource;
  /** Crea y persiste un usuario con el rol pedido, y emite su access token. */
  createUser: (
    role: RoleName,
    overrides?: { asCustomer?: boolean },
  ) => Promise<SecurityTestUser>;
  cleanupUserIds: string[];
}

/** Arranca la app completa (guards, pipes y middleware reales) contra la base de pruebas. */
export async function bootstrapSecurityApp(): Promise<SecurityTestContext> {
  requiresSecurityE2eEnvironment();

  // Garantiza el esquema aunque esta suite corra antes que las demás.
  const migrator = new DataSource({
    ...createDatabaseOptions(process.env),
    entities: [],
  });
  await migrator.initialize();
  await migrator.runMigrations({ transaction: 'all' });
  await migrator.destroy();

  const moduleFixture = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  const app = moduleFixture.createNestApplication();
  app.use(cookieParser());
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );
  await app.init();

  const dataSource = app.get(DataSource);
  const accessTokens = app.get(AccessTokenService);
  const passwordHasher = app.get(PasswordHasher);
  const cleanupUserIds: string[] = [];

  const createUser: SecurityTestContext['createUser'] = async (
    role,
    overrides = {},
  ) => {
    const id = randomUUID();
    const email = `security-${role.toLowerCase()}-${id}@example.com`.toLowerCase();
    const fullName = `Usuario de seguridad ${role}`;
    const channel = role === 'CALL_CENTER' ? 'CALL_CENTER' : 'WEB';
    const passwordHash = await passwordHasher.hash('Sup3rSecreta!');

    await dataSource.query(
      `INSERT INTO "identity"."users"
         ("id", "email", "password_hash", "full_name", "channel")
       VALUES ($1, $2, $3, $4, $5)`,
      [id, email, passwordHash, fullName, channel],
    );
    await dataSource.query(
      `INSERT INTO "identity"."user_roles" ("user_id", "role_id") VALUES ($1, $2)`,
      [id, role],
    );

    let customerId: string | undefined;
    if (role === 'CLIENT' || overrides.asCustomer) {
      customerId = randomUUID();
      await dataSource.query(
        `INSERT INTO "identity"."customers"
           ("id", "user_id", "nit", "cui", "phone", "address")
         VALUES ($1, $2, 'CF', $3, '+502 5555-0000', 'Ciudad de Guatemala')`,
        [customerId, id, String(Math.floor(Math.random() * 1e13)).padStart(13, '0')],
      );
    }

    const { token } = await accessTokens.issue({
      id,
      email,
      fullName,
      roles: [role],
      channel,
      customerId,
    });

    cleanupUserIds.push(id);
    return { id, email, fullName, roles: [role], channel, customerId, token };
  };

  return { app, dataSource, createUser, cleanupUserIds };
}

export async function teardownSecurityApp(
  context: SecurityTestContext,
): Promise<void> {
  if (context.cleanupUserIds.length > 0) {
    await context.dataSource.query(
      `DELETE FROM "identity"."customers" WHERE "user_id" = ANY($1::uuid[])`,
      [context.cleanupUserIds],
    );
    await context.dataSource.query(
      `DELETE FROM "identity"."user_roles" WHERE "user_id" = ANY($1::uuid[])`,
      [context.cleanupUserIds],
    );
    await context.dataSource.query(
      `DELETE FROM "identity"."users" WHERE "id" = ANY($1::uuid[])`,
      [context.cleanupUserIds],
    );
  }
  await context.app.close();
}

export function authHeader(user: SecurityTestUser): [string, string] {
  return ['Authorization', `Bearer ${user.token}`];
}
