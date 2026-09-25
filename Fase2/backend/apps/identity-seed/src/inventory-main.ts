import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { InventorySeedModule } from './inventory-seed.module.js';
import { InventorySeedService } from './inventory-seed.service.js';

async function bootstrap(): Promise<void> {
  const logger = new Logger('InventorySeed');
  const context = await NestFactory.createApplicationContext(
    InventorySeedModule,
    { logger: ['log', 'error', 'warn'] },
  );

  try {
    await context.get(InventorySeedService).run();
  } catch (error) {
    logger.error(
      'Falló la carga local de inventario.',
      error instanceof Error ? error.stack : String(error),
    );
    process.exitCode = 1;
  } finally {
    await context.close();
  }
}

await bootstrap();
