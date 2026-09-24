import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { LOGISTICS_PROVIDER_PORT } from '@sgo/contracts';
import { OutboxModule } from '@sgo/outbox';
import { AuthModule } from '../auth/auth.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { LogiExpressHttpAdapter } from './infrastructure/adapters/logiexpress-http.adapter.js';
import { ShipmentOriginResolverService } from './application/shipment-origin-resolver.service.js';
import { ShipmentsService } from './application/shipments.service.js';
import { ShipmentsController } from './shipments.controller.js';

@Module({
  imports: [ConfigModule, AuthModule, OrdersModule, OutboxModule],
  controllers: [ShipmentsController],
  providers: [
    {
      provide: LOGISTICS_PROVIDER_PORT,
      useClass: LogiExpressHttpAdapter,
    },
    LogiExpressHttpAdapter,
    ShipmentOriginResolverService,
    ShipmentsService,
  ],
  exports: [
    LOGISTICS_PROVIDER_PORT,
    LogiExpressHttpAdapter,
    ShipmentOriginResolverService,
    ShipmentsService,
  ],
})
export class LogisticsModule {}
