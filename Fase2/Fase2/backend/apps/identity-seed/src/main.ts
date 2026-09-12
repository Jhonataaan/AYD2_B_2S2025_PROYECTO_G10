import { NestFactory } from '@nestjs/core';
import { IdentitySeedModule } from './identity-seed.module.js';
import { IdentitySeedService } from './identity-seed.service.js';

const context = await NestFactory.createApplicationContext(IdentitySeedModule, {
  logger: ['log', 'error', 'warn'],
});

try {
  await context.get(IdentitySeedService).run();
} finally {
  await context.close();
}
