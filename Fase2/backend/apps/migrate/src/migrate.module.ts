import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from '@sgo/database';
import { environmentValidationSchema } from '@sgo/platform';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: environmentValidationSchema,
      cache: true,
    }),
    DatabaseModule,
  ],
})
export class MigrateModule {}
