import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { InventorySeedService } from './inventory-seed.service.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      envFilePath: ['../.env', '.env'],
    }),
  ],
  providers: [InventorySeedService],
})
export class InventorySeedModule {}
