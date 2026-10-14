import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  CREDIT_REPAYMENT_PERIOD_DAYS,
  type OperationContext,
} from '@sgo/contracts';
import { CreditStore } from '../infrastructure/credit.store.js';
import { CreditEligibilityService } from './credit-eligibility.service.js';
import { CREDIT_CLOCK, type CreditClock } from './credit.tokens.js';

const DAY_MS = 24 * 60 * 60 * 1000;

export class CreditApplicationNotFoundError extends Error {
  constructor() {
    super('La solicitud de crédito a evaluar no existe.');
    this.name = 'CreditApplicationNotFoundError';
  }
}

export type CreditEvaluationOutcome =
  | { outcome: 'APPROVED' | 'REJECTED' }
  | { outcome: 'ALREADY_DECIDED' }
  /** El ERP no pudo evaluar; hay que reintentar, no rechazar. */
  | { outcome: 'RETRY' };

export interface CreditEvaluationOptions {
  context: OperationContext;
  /**
   * Último intento permitido por el Outbox. Si aún no hay forma de evaluar, la
   * solicitud se cierra como rechazada con su razón pública (no por mal
   * comportamiento) para que el pedido vuelva a poder pagarse con PayKlik.
   */
  isFinalAttempt: boolean;
}

/**
 * Evalúa una solicitud pendiente y registra la decisión. La consulta al ERP
 * ocurre antes y fuera de cualquier transacción; luego la decisión, la
 * obligación, el efecto sobre el pedido y el evento se confirman juntos.
 */
@Injectable()
export class CreditDecisionService {
  private readonly logger = new Logger(CreditDecisionService.name);

  constructor(
    private readonly store: CreditStore,
    private readonly eligibility: CreditEligibilityService,
    @Inject(CREDIT_CLOCK) private readonly clock: CreditClock,
  ) {}

  async evaluate(
    applicationId: string,
    options: CreditEvaluationOptions,
  ): Promise<CreditEvaluationOutcome> {
    const application = await this.store.findById(applicationId);
    if (!application) throw new CreditApplicationNotFoundError();
    if (application.status !== 'PENDING_EVALUATION') {
      return { outcome: 'ALREADY_DECIDED' };
    }

    // La solicitud guarda users.id; el historial ERP está bajo customers.id.
    const decision = await this.eligibility.assess(
      {
        customerId: application.erpCustomerId ?? application.customerId,
        orderId: application.orderId,
        amount: {
          amountMinor: application.amountMinor,
          currency: application.currency,
        },
      },
      options.context,
    );

    if (decision.status === 'INDETERMINATE' && !options.isFinalAttempt) {
      this.logger.warn(
        `Solicitud ${application.id} no evaluable (${decision.publicReasonCodes.join(', ')}); se reintentará.`,
      );
      return { outcome: 'RETRY' };
    }

    const approved = decision.status === 'ELIGIBLE';
    const decidedAt = this.clock();
    const decided = await this.store.decide({
      applicationId: application.id,
      decision: approved ? 'APPROVED' : 'REJECTED',
      policyVersion: decision.policyVersion,
      publicReasonCodes: decision.publicReasonCodes,
      checks: decision.checks,
      decidedAt,
      dueAt: approved
        ? new Date(
            decidedAt.getTime() + CREDIT_REPAYMENT_PERIOD_DAYS * DAY_MS,
          )
        : null,
      correlationId: options.context.correlationId,
    });

    // Otro proceso decidió primero: este reintento no cambia nada.
    if (!decided) return { outcome: 'ALREADY_DECIDED' };
    return { outcome: approved ? 'APPROVED' : 'REJECTED' };
  }
}
