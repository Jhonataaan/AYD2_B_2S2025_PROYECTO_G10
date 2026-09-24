import { Injectable, NotFoundException } from '@nestjs/common';
import type {
  AuthUserContext,
  OperationContext,
  PaymentReconciliationOverviewDto,
  PaymentReconciliationResultDto,
} from '@sgo/contracts';
import {
  PaymentReconciliationService,
  PaymentReconciliationStore,
  ReconciliationPaymentNotFoundError,
} from '@sgo/payments';

const OVERVIEW_ITEMS_LIMIT = 100;
const OVERVIEW_HISTORY_LIMIT = 20;

/** Casos de uso del panel de Finanzas para cobros con resultado desconocido. */
@Injectable()
export class PaymentReconciliationPanelService {
  constructor(
    private readonly store: PaymentReconciliationStore,
    private readonly reconciliation: PaymentReconciliationService,
  ) {}

  async getOverview(): Promise<PaymentReconciliationOverviewDto> {
    const staleAfterSeconds = this.reconciliation.pendingStaleSeconds;
    const [summary, items, history] = await Promise.all([
      this.store.summarize(staleAfterSeconds),
      this.store.listUnresolved(staleAfterSeconds, OVERVIEW_ITEMS_LIMIT),
      this.store.listHistory(OVERVIEW_HISTORY_LIMIT),
    ]);
    return { summary, items, history, generatedAt: new Date().toISOString() };
  }

  /** Consulta a la pasarela de inmediato, sin esperar el reintento del worker. */
  async reconcileNow(
    paymentId: string,
    user: AuthUserContext,
    context: OperationContext,
  ): Promise<PaymentReconciliationResultDto> {
    try {
      const result = await this.reconciliation.reconcile(paymentId, {
        trigger: 'MANUAL',
        actorId: user.id,
        correlationId: context.correlationId,
      });
      return { paymentId, ...result };
    } catch (error) {
      if (error instanceof ReconciliationPaymentNotFoundError) {
        throw new NotFoundException('El pago solicitado no existe.');
      }
      throw error;
    }
  }
}
