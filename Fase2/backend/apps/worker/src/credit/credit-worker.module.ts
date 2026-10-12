import { Module } from '@nestjs/common';
import { CreditModule } from '@sgo/credit';
import { OutboxWorkerModule } from '../outbox/outbox-worker.module.js';
import {
  CreditEvaluationHandler,
  CreditEvaluationHandlerRegistrar,
} from './credit-evaluation.handler.js';
import { CreditRecoverySweeper } from './credit-recovery.sweeper.js';
import { CreditDecisionNotificationHandler } from '../notifications/credit-decision-notification.handler.js';
import { CreditNotificationHandlerRegistrar } from '../notifications/credit-notification-handler.registrar.js';

@Module({
  imports: [OutboxWorkerModule, CreditModule],
  providers: [
    CreditEvaluationHandler,
    CreditEvaluationHandlerRegistrar,
    CreditRecoverySweeper,
    CreditDecisionNotificationHandler,
    CreditNotificationHandlerRegistrar,
  ],
})
export class CreditWorkerModule {}
