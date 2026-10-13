import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from '@sgo/database';
import { environmentValidationSchema } from '@sgo/platform';
import { OutboxWorkerModule } from './outbox/outbox-worker.module.js';
import { PaymentsWorkerModule } from './payments/payments-worker.module.js';
import { BillingWorkerModule } from './billing/billing-worker.module.js';
import { ReservationsWorkerModule } from './reservations/reservations-worker.module.js';
import { PosIntegrationWorkerModule } from './pos-integration/pos-integration-worker.module.js';
import { ErpExportWorkerModule } from './erp-export/erp-export-worker.module.js';
import { LogisticsWorkerModule } from './logistics/logistics-worker.module.js';
import { CreditWorkerModule } from './credit/credit-worker.module.js';
import { ErpSaleWorkerModule } from './erp-sale/erp-sale-worker.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: environmentValidationSchema,
      cache: true,
    }),
    DatabaseModule,
    OutboxWorkerModule,
    PaymentsWorkerModule,
    BillingWorkerModule,
    ReservationsWorkerModule,
    PosIntegrationWorkerModule,
    ErpExportWorkerModule,
    LogisticsWorkerModule,
    CreditWorkerModule,
    ErpSaleWorkerModule,
  ],
})
export class WorkerModule {}
