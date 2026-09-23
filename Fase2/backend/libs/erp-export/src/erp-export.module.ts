import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ERP_EXPORT_PORT } from '@sgo/contracts';
import { ErpExportStore } from './erp-export.store.js';

// importacion de adaptador de erp-http-adapter sin tocar el archivo original
import { ErpHttpAdapter } from '../../../apps/api/src/admin/erp-simulator/adapters/erp-http.adapter.js';

@Module({
  imports: [ConfigModule],
  providers: [
    ErpExportStore,
    {
      provide: ERP_EXPORT_PORT,
      useClass: ErpHttpAdapter,
    },
  ],
  exports: [ErpExportStore, ERP_EXPORT_PORT],
})
export class ErpExportModule {}