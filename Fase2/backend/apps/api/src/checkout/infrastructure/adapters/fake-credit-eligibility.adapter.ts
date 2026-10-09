import { Injectable } from '@nestjs/common';
import type {
  CreditEligibilityPort,
  CreditEligibilityQueryV1,
  CreditEligibilityResultV1,
  CreditEligibilityStatus,
  CreditPublicReasonCode,
  OperationContext,
} from '@sgo/contracts';

@Injectable()
export class FakeCreditEligibilityAdapter implements CreditEligibilityPort {
  private forcedStatus: CreditEligibilityStatus | null = null;
  private forcedReasons: CreditPublicReasonCode[] = [];

  /**
   * Permite fijar un estado específico para pruebas automatizadas.
   */
  setForcedResult(
    status: CreditEligibilityStatus | null,
    reasons: CreditPublicReasonCode[] = [],
  ): void {
    this.forcedStatus = status;
    this.forcedReasons = reasons;
  }

  async evaluateEligibility(
    query: CreditEligibilityQueryV1,
    _context: OperationContext,
  ): Promise<CreditEligibilityResultV1> {
    const now = new Date();
    const validUntil = new Date(now.getTime() + 15 * 60 * 1000).toISOString();

    if (this.forcedStatus) {
      return {
        status: this.forcedStatus,
        policyVersion: 'v1.0.0-mock',
        evaluatedAt: now.toISOString(),
        validUntil,
        publicReasonCodes: this.forcedReasons,
      };
    }

    // Regla de montos: si el monto supera Q 50,000 no se soporta crédito directo
    if (query.amount && query.amount.amountMinor > 5000000) {
      return {
        status: 'INELIGIBLE',
        policyVersion: 'v1.0.0-policy',
        evaluatedAt: now.toISOString(),
        validUntil,
        publicReasonCodes: ['AMOUNT_NOT_SUPPORTED'],
      };
    }

    // Marcadores por ID de cliente para pruebas
    if (query.customerId.includes('ineligible')) {
      return {
        status: 'INELIGIBLE',
        policyVersion: 'v1.0.0-policy',
        evaluatedAt: now.toISOString(),
        validUntil,
        publicReasonCodes: ['POLICY_CRITERIA_NOT_MET'],
      };
    }

    if (query.customerId.includes('no-history')) {
      return {
        status: 'INELIGIBLE',
        policyVersion: 'v1.0.0-policy',
        evaluatedAt: now.toISOString(),
        validUntil,
        publicReasonCodes: ['INSUFFICIENT_HISTORY'],
      };
    }

    if (query.customerId.includes('unavailable')) {
      return {
        status: 'INDETERMINATE',
        policyVersion: 'v1.0.0-policy',
        evaluatedAt: now.toISOString(),
        validUntil,
        publicReasonCodes: ['HISTORY_UNAVAILABLE'],
      };
    }

    // Por defecto, cliente elegible con política v1
    return {
      status: 'ELIGIBLE',
      policyVersion: 'v1.0.0-policy',
      evaluatedAt: now.toISOString(),
      validUntil,
      publicReasonCodes: [],
    };
  }
}
