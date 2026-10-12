import { Inject, Injectable } from '@nestjs/common';
import type {
  CreditEligibilityPort,
  CreditEligibilityQueryV1,
  CreditEligibilityResultV1,
  OperationContext,
} from '@sgo/contracts';
import {
  assessAmount,
  evaluateCreditPolicy,
  type CreditPolicyConfig,
  type CreditPolicyDecision,
} from '../domain/credit-policy.js';
import { normalizeCreditSignals } from '../domain/credit-signals.js';
import {
  CREDIT_CLOCK,
  CREDIT_HISTORY_READER_PORT,
  CREDIT_POLICY_CONFIG,
  type CreditClock,
  type CreditHistoryReader,
} from './credit.tokens.js';

/**
 * Caso de uso de elegibilidad: orquesta lectura del historial, normalización
 * y política. No conoce HTTP ni SQL; solo depende de puertos.
 */
@Injectable()
export class CreditEligibilityService implements CreditEligibilityPort {
  constructor(
    @Inject(CREDIT_HISTORY_READER_PORT)
    private readonly history: CreditHistoryReader,
    @Inject(CREDIT_POLICY_CONFIG) private readonly config: CreditPolicyConfig,
    @Inject(CREDIT_CLOCK) private readonly clock: CreditClock,
  ) {}

  /** Resultado público: lo que ve el checkout. */
  async evaluateEligibility(
    query: CreditEligibilityQueryV1,
    context: OperationContext,
  ): Promise<CreditEligibilityResultV1> {
    const decision = await this.assess(query, context);
    return {
      status: decision.status,
      policyVersion: decision.policyVersion,
      evaluatedAt: decision.evaluatedAt,
      ...(decision.validUntil ? { validUntil: decision.validUntil } : {}),
      publicReasonCodes: decision.publicReasonCodes,
    };
  }

  /** Decisión completa con las reglas evaluadas; es de uso interno. */
  async assess(
    query: CreditEligibilityQueryV1,
    context: OperationContext,
  ): Promise<CreditPolicyDecision> {
    const now = this.clock();

    // Un monto no soportado se rechaza sin consultar al ERP: ahorra latencia.
    if (!assessAmount(query.amount, this.config).passed) {
      return evaluateCreditPolicy(
        {
          amount: query.amount,
          signals: {
            purchases: { kind: 'NO_HISTORY' },
            payments: { kind: 'NO_HISTORY' },
            returns: { kind: 'NO_HISTORY' },
            incidents: { kind: 'NO_HISTORY' },
          },
          now,
        },
        this.config,
      );
    }

    const snapshot = await this.history.getCustomerCreditHistory(
      { customerId: query.customerId },
      context,
    );
    return evaluateCreditPolicy(
      {
        amount: query.amount,
        signals: normalizeCreditSignals(snapshot, this.config.currency),
        now,
      },
      this.config,
    );
  }
}
