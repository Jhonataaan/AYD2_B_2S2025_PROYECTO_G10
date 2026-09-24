import type { DataSourceOptions } from 'typeorm';
import { MODULE_MIGRATIONS } from './migrations/index.js';

type PostgresDataSourceOptions = Extract<
  DataSourceOptions,
  { type: 'postgres' }
>;
type DatabaseEnvironment = Readonly<Record<string, string | undefined>>;

export function createDatabaseOptions(
  environment: DatabaseEnvironment = process.env,
): PostgresDataSourceOptions {
  const common = {
    type: 'postgres' as const,
    synchronize: false,
    migrationsRun: false,
    migrationsTableName: 'typeorm_migrations',
    migrations: MODULE_MIGRATIONS,
    entities: [],
    logging: environment.DB_LOGGING === 'true',
    ssl:
      environment.DB_SSL === 'true'
        ? {
            rejectUnauthorized:
              environment.DB_SSL_REJECT_UNAUTHORIZED !== 'false',
          }
        : false,
  };

  if (environment.DATABASE_URL) {
    return { ...common, url: environment.DATABASE_URL };
  }

  return {
    ...common,
    host: environment.DB_HOST ?? 'localhost',
    port: Number(environment.DB_PORT ?? 5432),
    username: environment.DB_USER ?? 'sgo',
    password: environment.DB_PASSWORD ?? 'sgo_dev_password',
    database: environment.DB_NAME ?? 'sgo',
  };
}
