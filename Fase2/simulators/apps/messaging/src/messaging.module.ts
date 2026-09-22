import { Module } from '@nestjs/common';
import { SimulatorCoreModule } from '@simulators/simulator-core';
import { MessagingController } from './messaging.controller.js';
import { MessagingAdminController } from './messaging-admin.controller.js';
import { MessagingAdminService } from './messaging-admin.service.js';
import { MessagingService } from './messaging.service.js';
import { MessagingStoreRepository } from './infrastructure/messaging-store.repository.js';

@Module({
  imports: [SimulatorCoreModule.forRoot({ name: 'Messaging' })],
  controllers: [MessagingController, MessagingAdminController],
  providers: [
    MessagingService,
    MessagingAdminService,
    MessagingStoreRepository,
  ],
})
export class MessagingModule {}
