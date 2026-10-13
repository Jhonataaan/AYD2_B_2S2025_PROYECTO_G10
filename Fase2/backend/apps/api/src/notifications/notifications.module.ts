import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  NotificationHistoryEntity,
  NotificationPreferenceEntity,
} from '@sgo/notifications';
import { AuthModule } from '../auth/auth.module.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';
import { NotificationStreamController } from './realtime/notification-stream.controller.js';
import { NotificationStreamService } from './realtime/notification-stream.service.js';
import { PostgresNotificationListener } from './realtime/postgres-notification-listener.service.js';

@Module({
  imports: [
    AuthModule,
    TypeOrmModule.forFeature([
      NotificationHistoryEntity,
      NotificationPreferenceEntity,
    ]),
  ],
  controllers: [NotificationsController, NotificationStreamController],
  providers: [
    NotificationsService,
    NotificationStreamService,
    PostgresNotificationListener,
  ],
})
export class NotificationsModule {}
