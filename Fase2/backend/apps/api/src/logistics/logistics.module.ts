import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { LOGISTICS_PROVIDER_PORT } from '@sgo/contracts';
import { LogiExpressHttpAdapter } from './infrastructure/adapters/logiexpress-http.adapter.js';

@Module({
  imports: [ConfigModule],
  providers: [
    {
      provide: LOGISTICS_PROVIDER_PORT,
      useClass: LogiExpressHttpAdapter,
    },
    LogiExpressHttpAdapter,
  ],
  exports: [LOGISTICS_PROVIDER_PORT, LogiExpressHttpAdapter],
})
export class LogisticsModule {}
