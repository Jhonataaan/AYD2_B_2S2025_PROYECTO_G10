import { Module } from '@nestjs/common';
import { OutboxModule } from '@sgo/outbox';
import { AuthModule } from '../../auth/auth.module.js';
import { OutboxAdminController } from './outbox-admin.controller.js';

@Module({
  imports: [AuthModule, OutboxModule],
  controllers: [OutboxAdminController],
})
export class OutboxAdminModule {}
