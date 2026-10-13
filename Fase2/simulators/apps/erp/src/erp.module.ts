import { Module } from "@nestjs/common";
import { SimulatorCoreModule } from "@simulators/simulator-core";
import { ErpController } from "./erp.controller.js";
import { ErpService } from "./erp.service.js";
import { Pool } from 'pg';
import { ErpHistoryStore } from './erp-history.store.js';

function erpHistoryStore(): ErpHistoryStore {
  const password = process.env.ERP_DB_PASSWORD;
  if (process.env.NODE_ENV === 'production' && !password) {
    throw new Error('ERP_DB_PASSWORD es obligatoria para el ERP en producción');
  }
  return new ErpHistoryStore(new Pool({
    host: process.env.ERP_DB_HOST ?? 'postgres',
    port: Number(process.env.ERP_DB_PORT ?? 5432),
    user: process.env.ERP_DB_USER ?? 'sgo',
    password,
    database: process.env.ERP_DB_NAME ?? 'sgo',
    max: 5,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000,
  }));
}

@Module({
  imports: [SimulatorCoreModule.forRoot({ name: "ERP-Core" })],
  controllers: [ErpController],
  providers: [ErpService, { provide: ErpHistoryStore, useFactory: erpHistoryStore }],
})
export class ErpModule {}
