import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module.js';
import { NotificationHistoryEntity } from './infrastructure/persistence/notification-history.entity.js';
import { NotificationPreferenceEntity } from './infrastructure/persistence/notification-preference.entity.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';

@Module({
  imports: [
    AuthModule,
    TypeOrmModule.forFeature([
      NotificationHistoryEntity,
      NotificationPreferenceEntity,
    ]),
  ],
  controllers: [NotificationsController],
  providers: [NotificationsService],
})
export class NotificationsModule {}
