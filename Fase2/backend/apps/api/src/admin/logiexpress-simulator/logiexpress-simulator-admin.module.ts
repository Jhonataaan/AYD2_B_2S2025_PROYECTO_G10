import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from '../../auth/auth.module.js';
import { LogiexpressSimulatorAdminController } from './logiexpress-simulator-admin.controller.js';
import { LogiexpressSimulatorProxyService } from './logiexpress-simulator-proxy.service.js';

@Module({
  imports: [ConfigModule, AuthModule],
  controllers: [LogiexpressSimulatorAdminController],
  providers: [LogiexpressSimulatorProxyService],
  exports: [LogiexpressSimulatorProxyService],
})
export class LogiexpressSimulatorAdminModule {}
