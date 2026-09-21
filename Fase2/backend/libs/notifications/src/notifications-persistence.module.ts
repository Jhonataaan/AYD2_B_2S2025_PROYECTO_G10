import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { NotificationDeliveryStore } from './notification-delivery.store.js';
import { NotificationHistoryEntity } from './infrastructure/persistence/notification-history.entity.js';
import { NotificationPreferenceEntity } from './infrastructure/persistence/notification-preference.entity.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      NotificationHistoryEntity,
      NotificationPreferenceEntity,
    ]),
  ],
  providers: [NotificationDeliveryStore],
  exports: [NotificationDeliveryStore],
})
export class NotificationsPersistenceModule {}
