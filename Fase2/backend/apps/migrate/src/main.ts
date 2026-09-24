import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { MigrateModule } from './migrate.module.js';

async function bootstrap(): Promise<void> {
  const logger = new Logger('Migrate');
  const app = await NestFactory.createApplicationContext(MigrateModule, {
    logger: ['error', 'warn', 'log'],
  });

  try {
    const dataSource = app.get(DataSource);
    const migrations = await dataSource.runMigrations({ transaction: 'all' });
    logger.log(
      migrations.length === 0
        ? 'Database is already up to date.'
        : `Applied ${migrations.length} migration(s).`,
    );
  } finally {
    await app.close();
  }
}

bootstrap().catch((error: unknown) => {
  const logger = new Logger('Migrate');
  logger.error(
    'Migration failed.',
    error instanceof Error ? error.stack : String(error),
  );
  process.exitCode = 1;
});
