import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from '@sgo/database';
import { environmentValidationSchema } from '@sgo/platform';
import { WorkerService } from './worker.service.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: environmentValidationSchema,
      cache: true,
    }),
    DatabaseModule,
  ],
  providers: [WorkerService],
})
export class WorkerModule {}
