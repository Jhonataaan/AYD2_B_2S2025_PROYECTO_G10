import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OutboxModule } from '@sgo/outbox';
import { AuthModule } from '../auth/auth.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { InventoryModule } from '../inventory/inventory.module.js';
import { IncidentEntity } from './infrastructure/persistence/incident.entity.js';
import { IncidentItemEntity } from './infrastructure/persistence/incident-item.entity.js';
import { INCIDENT_REPOSITORY } from './application/ports/incident-repository.port.js';
import { IncidentsRepository } from './infrastructure/persistence/incidents.repository.js';
import { INCIDENT_USE_CASES } from './application/ports/incident-use-cases.port.js';
import { IncidentsService } from './application/incidents.service.js';
import { IncidentsController } from './infrastructure/http/incidents.controller.js';
import { OrderIncidentsController } from './infrastructure/http/order-incidents.controller.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([IncidentEntity, IncidentItemEntity]),
    AuthModule,
    PaymentsModule,
    InventoryModule,
    OutboxModule,
  ],
  controllers: [IncidentsController, OrderIncidentsController],
  providers: [
    {
      provide: INCIDENT_REPOSITORY,
      useClass: IncidentsRepository,
    },
    {
      provide: INCIDENT_USE_CASES,
      useClass: IncidentsService,
    },
  ],
  exports: [INCIDENT_USE_CASES, INCIDENT_REPOSITORY],
})
export class IncidentsModule {}
