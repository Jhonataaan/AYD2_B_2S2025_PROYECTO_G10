import { Module } from '@nestjs/common';
import { ErpSimulatorAdminController } from './erp-simulator-admin.controller.js';
import { ErpSimulatorProxyService } from './erp-simulator-proxy.service.js';
import { ErpHttpAdapter } from './adapters/erp-http.adapter.js';
import { ERP_EXPORT_PORT } from '@sgo/contracts';
import { AuthModule } from '../../auth/auth.module.js';

@Module({
  controllers: [ErpSimulatorAdminController],
  providers: [
    ErpSimulatorProxyService,
    ErpHttpAdapter,
    {
      provide: ERP_EXPORT_PORT,
      useExisting: ErpHttpAdapter,
    },
  ],
  exports: [ErpSimulatorProxyService, ERP_EXPORT_PORT, ErpHttpAdapter],
  imports: [AuthModule],
})
export class ErpSimulatorAdminModule {}
