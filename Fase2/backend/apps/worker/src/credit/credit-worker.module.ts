import { Module } from '@nestjs/common';
import { CreditModule } from '@sgo/credit';
import { OutboxWorkerModule } from '../outbox/outbox-worker.module.js';
import {
  CreditEvaluationHandler,
  CreditEvaluationHandlerRegistrar,
} from './credit-evaluation.handler.js';
import { CreditRecoverySweeper } from './credit-recovery.sweeper.js';

@Module({
  imports: [OutboxWorkerModule, CreditModule],
  providers: [
    CreditEvaluationHandler,
    CreditEvaluationHandlerRegistrar,
    CreditRecoverySweeper,
  ],
})
export class CreditWorkerModule {}
