import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from '../auth/auth.module.js';
import { ErpExportModule } from '@sgo/erp-export';
import { OperationsErpController } from './operations-erp.controller.js';
import { OperationsErpService } from './operations-erp.service.js';


@Module({
  imports: [ConfigModule, AuthModule, ErpExportModule],
  controllers: [OperationsErpController],
  providers: [OperationsErpService],
  exports: [OperationsErpService],
})
export class ErpExportApiModule {}