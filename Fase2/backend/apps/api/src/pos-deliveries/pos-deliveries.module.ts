import { Module } from '@nestjs/common';
import { PosIntegrationModule } from '@sgo/pos-integration';
import { AuthModule } from '../auth/auth.module.js';
import { PosDeliveriesService } from './application/pos-deliveries.service.js';
import { POS_DELIVERIES_USE_CASES } from './application/ports/pos-deliveries-use-cases.port.js';
import { PosDeliveriesController } from './pos-deliveries.controller.js';

@Module({
  imports: [AuthModule, PosIntegrationModule],
  controllers: [PosDeliveriesController],
  providers: [
    PosDeliveriesService,
    {
      provide: POS_DELIVERIES_USE_CASES,
      useExisting: PosDeliveriesService,
    },
  ],
  exports: [PosDeliveriesService, POS_DELIVERIES_USE_CASES],
})
export class PosDeliveriesModule {}
