import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ErpExportModule } from '@sgo/erp-export';
import { ErpExportSweeper } from './erp-export.sweeper.js';

@Module({
  imports: [ConfigModule, ErpExportModule],
  providers: [ErpExportSweeper],
  exports: [ErpExportSweeper],
})
export class ErpExportWorkerModule {}