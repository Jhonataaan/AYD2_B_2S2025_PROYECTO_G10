import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CREDIT_APPLICATION_PORT,
  CREDIT_ELIGIBILITY_PORT,
} from '@sgo/contracts';
import { ErpCreditHistoryModule } from '@sgo/erp-credit-history';
import { OutboxModule } from '@sgo/outbox';
import { CreditApplicationService } from './application/credit-application.service.js';
import { CreditDecisionService } from './application/credit-decision.service.js';
import { CreditEligibilityService } from './application/credit-eligibility.service.js';
import { ErpCreditHistoryReader } from './application/erp-credit-history.reader.js';
import {
  CREDIT_CLOCK,
  CREDIT_HISTORY_READER_PORT,
  CREDIT_INCIDENT_COUNTER_PORT,
  CREDIT_POLICY_CONFIG,
} from './application/credit.tokens.js';
import { creditPolicyConfigFromEnv } from './credit-policy.config.js';
import { CreditStore } from './infrastructure/credit.store.js';
import { SupportIncidentCounterAdapter } from './infrastructure/support-incident-counter.adapter.js';

/**
 * Módulo de crédito propio: evaluación de elegibilidad, solicitudes y
 * obligaciones. Lo comparten la API (consulta y alta de solicitudes) y el
 * worker (evaluación asíncrona).
 */
@Module({
  imports: [OutboxModule, ErpCreditHistoryModule],
  providers: [
    CreditStore,
    CreditEligibilityService,
    CreditApplicationService,
    CreditDecisionService,
    ErpCreditHistoryReader,
    SupportIncidentCounterAdapter,
    { provide: CREDIT_CLOCK, useValue: () => new Date() },
    { provide: CREDIT_HISTORY_READER_PORT, useExisting: ErpCreditHistoryReader },
    {
      provide: CREDIT_INCIDENT_COUNTER_PORT,
      useExisting: SupportIncidentCounterAdapter,
    },
    {
      provide: CREDIT_POLICY_CONFIG,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        creditPolicyConfigFromEnv((key) => config.get<string>(key)),
    },
    { provide: CREDIT_ELIGIBILITY_PORT, useExisting: CreditEligibilityService },
    { provide: CREDIT_APPLICATION_PORT, useExisting: CreditApplicationService },
  ],
  exports: [
    CREDIT_ELIGIBILITY_PORT,
    CREDIT_APPLICATION_PORT,
    CreditStore,
    CreditDecisionService,
  ],
})
export class CreditModule {}
