import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module.js';
import { MessagingSimulatorAdminController } from './messaging-simulator-admin.controller.js';
import { MessagingSimulatorProxyService } from './messaging-simulator-proxy.service.js';

@Module({
  imports: [AuthModule],
  controllers: [MessagingSimulatorAdminController],
  providers: [MessagingSimulatorProxyService],
})
export class MessagingSimulatorAdminModule {}
