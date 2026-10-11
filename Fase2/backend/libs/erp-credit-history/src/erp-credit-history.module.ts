import { Module } from '@nestjs/common';
import { ERP_CREDIT_HISTORY_PORT } from '../../contracts/src/erp/erp-credit-history.port.js';
import { ErpCreditHistoryHttpAdapter } from './erp-credit-history-http.adapter.js';

@Module({
  providers: [
    {
      provide: ERP_CREDIT_HISTORY_PORT,
      useClass: ErpCreditHistoryHttpAdapter,
    },
    ErpCreditHistoryHttpAdapter,
  ],
  exports: [ERP_CREDIT_HISTORY_PORT, ErpCreditHistoryHttpAdapter],
})
export class ErpCreditHistoryModule {}