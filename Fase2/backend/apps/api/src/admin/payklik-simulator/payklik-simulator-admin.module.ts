import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module.js';
import { PayklikSimulatorAdminController } from './payklik-simulator-admin.controller.js';
import { PayklikSimulatorProxyService } from './payklik-simulator-proxy.service.js';

@Module({
  imports: [AuthModule],
  controllers: [PayklikSimulatorAdminController],
  providers: [PayklikSimulatorProxyService],
})
export class PayklikSimulatorAdminModule {}
