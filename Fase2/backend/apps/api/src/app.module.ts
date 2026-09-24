import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from '@sgo/database';
import { environmentValidationSchema, PlatformModule } from '@sgo/platform';
import { LoggerModule } from 'nestjs-pino';
import { PosSimulatorAdminModule } from './admin/pos-simulator/pos-simulator-admin.module.js';
import { MessagingSimulatorAdminModule } from './admin/messaging-simulator/messaging-simulator-admin.module.js';
import { PayklikSimulatorAdminModule } from './admin/payklik-simulator/payklik-simulator-admin.module.js';
import { AuthModule } from './auth/auth.module.js';
import { CartModule } from './cart/cart.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { HealthModule } from './health/health.module.js';
import { InventoryModule } from './inventory/inventory.module.js';
import { OrdersModule } from './orders/orders.module.js';
import { CheckoutModule } from './checkout/checkout.module.js';
import { ReservationsModule } from './reservations/reservations.module.js';
import { PosDeliveriesModule } from './pos-deliveries/pos-deliveries.module.js';
import { SupportModule } from './support/support.module.js';
import { OutboxAdminModule } from './admin/outbox/outbox-admin.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { PaymentsModule } from './payments/payments.module.js';
import { LogisticsModule } from './logistics/logistics.module.js';
import { LogiexpressSimulatorAdminModule } from './admin/logiexpress-simulator/logiexpress-simulator-admin.module.js';

import { SatSimulatorAdminModule } from './admin/sat-simulator/sat-simulator-admin.module.js';
import { BillingModule } from './billing/billing.module.js';
import { ErpSimulatorAdminModule } from './admin/erp-simulator/erp-simulator-admin.module.js';

import { ErpExportApiModule } from './erp-export/erp-export-api.module.js';
import { IncidentsModule } from './incidents/incidents.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: environmentValidationSchema,
      cache: true,
    }),
    LoggerModule.forRoot({
      pinoHttp: {
        autoLogging: false,
        level: process.env.LOG_LEVEL ?? 'info',
        redact: ['req.headers.authorization', 'req.headers.cookie'],
      },
    }),
    DatabaseModule,
    PlatformModule,
    HealthModule,
    AuthModule,
    CatalogModule,
    CartModule,
    OrdersModule,
    CheckoutModule,
    SupportModule,
    PosSimulatorAdminModule,
    MessagingSimulatorAdminModule,
    PayklikSimulatorAdminModule,
    InventoryModule,
    ReservationsModule,
    PosDeliveriesModule,
    OutboxAdminModule,
    SatSimulatorAdminModule,
    NotificationsModule,
    PaymentsModule,
    BillingModule,
    LogisticsModule,
    LogiexpressSimulatorAdminModule,
    ErpSimulatorAdminModule,
    ErpExportApiModule,
    IncidentsModule,
  ],
})
export class AppModule {}
