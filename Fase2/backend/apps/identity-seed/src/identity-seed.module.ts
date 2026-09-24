import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from '@sgo/database';
import { PasswordHasher } from '@sgo/security';
import { IdentitySeedService } from './identity-seed.service.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true }),
    DatabaseModule,
  ],
  providers: [IdentitySeedService, PasswordHasher],
})
export class IdentitySeedModule {}
