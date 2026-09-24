import {
  MiddlewareConsumer,
  Module,
  NestModule,
  RequestMethod,
} from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { CorrelationMiddleware } from './correlation/correlation.middleware.js';
import { ProblemDetailsFilter } from './errors/problem-details.filter.js';
import { IdempotencyKeyGuard } from './idempotency/idempotency-key.guard.js';
import { HttpLoggingInterceptor } from './logging/http-logging.interceptor.js';

@Module({
  providers: [
    { provide: APP_FILTER, useClass: ProblemDetailsFilter },
    { provide: APP_GUARD, useClass: IdempotencyKeyGuard },
    { provide: APP_INTERCEPTOR, useClass: HttpLoggingInterceptor },
  ],
})
export class PlatformModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(CorrelationMiddleware)
      .forRoutes({ path: '{*splat}', method: RequestMethod.ALL });
  }
}
