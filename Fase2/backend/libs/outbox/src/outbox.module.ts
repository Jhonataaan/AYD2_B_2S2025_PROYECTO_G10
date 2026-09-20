import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OutboxQueryService } from './application/outbox-query.service.js';
import { OutboxReprocessService } from './application/outbox-reprocess.service.js';
import { OutboxService } from './application/outbox.service.js';
import { OutboxWorkerStore } from './infrastructure/postgres/outbox-worker.store.js';
import { OutboxJobAttemptEntity } from './infrastructure/persistence/outbox-job-attempt.entity.js';
import { OutboxJobEntity } from './infrastructure/persistence/outbox-job.entity.js';
import { OutboxJobReprocessEntity } from './infrastructure/persistence/outbox-job-reprocess.entity.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      OutboxJobEntity,
      OutboxJobAttemptEntity,
      OutboxJobReprocessEntity,
    ]),
  ],
  providers: [
    OutboxService,
    OutboxQueryService,
    OutboxReprocessService,
    OutboxWorkerStore,
  ],
  exports: [
    OutboxService,
    OutboxQueryService,
    OutboxReprocessService,
    OutboxWorkerStore,
  ],
})
export class OutboxModule {}
