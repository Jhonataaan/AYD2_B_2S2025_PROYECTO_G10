import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module.js';
import { PosSimulatorAdminController } from './pos-simulator-admin.controller.js';
import { PosSimulatorProxyService } from './pos-simulator-proxy.service.js';

@Module({
  imports: [AuthModule],
  controllers: [PosSimulatorAdminController],
  providers: [PosSimulatorProxyService],
})
export class PosSimulatorAdminModule {}
