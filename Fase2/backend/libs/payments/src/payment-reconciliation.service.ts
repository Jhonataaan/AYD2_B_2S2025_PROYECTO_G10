import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  PAYMENT_PROVIDER_PORT,
  PaymentProviderError,
  type PaymentProviderPort,
  type PaymentReconciliationOutcome,
  type PaymentReconciliationTrigger,
  type PaymentStatus,
  type ProviderPayment,
} from '@sgo/contracts';
import {
  PaymentReconciliationStore,
  type ChargeResolution,
  type ReconcilablePayment,
} from './payment-reconciliation.store.js';

const DEFAULT_PENDING_STALE_SECONDS = 120;

/** Fallos tras los cuales el cobro pudo haberse procesado: se reintenta con la misma llave. */
const UNKNOWN_OUTCOME_CODES: readonly string[] = [
  'PROVIDER_TIMEOUT',
  'PROVIDER_UNAVAILABLE',
];

export class ReconciliationPaymentNotFoundError extends Error {
  constructor() {
    super('El pago a conciliar no existe.');
    this.name = 'ReconciliationPaymentNotFoundError';
  }
}

export interface ReconcileOptions {
  trigger: PaymentReconciliationTrigger;
  actorId?: string | null;
  correlationId: string;
  signal?: AbortSignal;
}

export interface ReconcileResult {
  outcome: PaymentReconciliationOutcome;
  status: PaymentStatus;
  errorCode: string | null;
}

/**
 * Resuelve un cobro con resultado desconocido consultando a PayKlik por la llave
 * estable `payment:<id>`. Si la pasarela nunca lo procesó, reintenta el cobro con
 * esa misma llave: el proveedor devuelve el mismo pago si ya existía, así que
 * ni un timeout ni un reintento del worker pueden cobrar dos veces.
 */
@Injectable()
export class PaymentReconciliationService {
  readonly pendingStaleSeconds: number;

  constructor(
    private readonly store: PaymentReconciliationStore,
    @Inject(PAYMENT_PROVIDER_PORT) private readonly provider: PaymentProviderPort,
    config: ConfigService,
  ) {
    this.pendingStaleSeconds = config.get<number>(
      'PAYMENT_PENDING_STALE_SECONDS',
      DEFAULT_PENDING_STALE_SECONDS,
    );
  }

  async reconcile(
    paymentId: string,
    options: ReconcileOptions,
  ): Promise<ReconcileResult> {
    const payment = await this.store.findForReconciliation(paymentId);
    if (!payment) throw new ReconciliationPaymentNotFoundError();

    if (payment.status !== 'PENDING' && payment.status !== 'UNKNOWN') {
      return this.unchanged('ALREADY_RESOLVED', payment.status);
    }
    // Un cobro PENDING reciente todavía lo está procesando la API.
    if (
      payment.status === 'PENDING' &&
      Date.now() - payment.updatedAt.getTime() <
        this.pendingStaleSeconds * 1_000
    ) {
      return this.unchanged('IN_PROGRESS', payment.status);
    }

    const resolution = await this.consultProvider(payment, options);
    const applied = await this.store.applyResolution({
      paymentId: payment.id,
      resolution,
      trigger: options.trigger,
      actorId: options.actorId ?? null,
      correlationId: options.correlationId,
    });
    if (!applied) return this.unchanged('ALREADY_RESOLVED', payment.status);

    return {
      outcome: resolution.outcome,
      status: applied.status,
      errorCode: resolution.errorCode ?? null,
    };
  }

  private async consultProvider(
    payment: ReconcilablePayment,
    options: ReconcileOptions,
  ): Promise<ChargeResolution> {
    const providerKey = `payment:${payment.id}`;
    try {
      let providerPayment = await this.provider.findPaymentByIdempotencyKey(
        providerKey,
        { correlationId: options.correlationId, signal: options.signal },
      );
      if (!providerPayment) {
        if (!payment.paymentToken) {
          return needsReview('PAYMENT_TOKEN_UNAVAILABLE');
        }
        // La pasarela nunca lo procesó: reintento con la llave original.
        providerPayment = await this.provider.createPayment(
          {
            orderId: payment.orderId,
            amount: {
              amountMinor: payment.amountMinor,
              currency: payment.currency,
            },
            method: 'CARD',
            paymentToken: payment.paymentToken,
          },
          {
            correlationId: options.correlationId,
            idempotencyKey: providerKey,
            actorId: options.actorId ?? undefined,
            signal: options.signal,
          },
        );
      }
      return resolutionFromProvider(payment, providerPayment);
    } catch (error) {
      if (options.signal?.aborted) throw error;
      const code =
        error instanceof PaymentProviderError ? error.code : 'UNEXPECTED_ERROR';
      return UNKNOWN_OUTCOME_CODES.includes(code)
        ? {
            paymentStatus: 'UNKNOWN',
            outcome: 'STILL_UNKNOWN',
            errorCode: code,
          }
        : needsReview(code);
    }
  }

  private unchanged(
    outcome: 'ALREADY_RESOLVED' | 'IN_PROGRESS',
    status: PaymentStatus,
  ): ReconcileResult {
    return { outcome, status, errorCode: null };
  }
}

/** Una respuesta incoherente o un fallo no transitorio nunca autoriza a dar el cobro por rechazado. */
function needsReview(errorCode: string): ChargeResolution {
  return { paymentStatus: 'UNKNOWN', outcome: 'NEEDS_REVIEW', errorCode };
}

function resolutionFromProvider(
  payment: ReconcilablePayment,
  provider: ProviderPayment,
): ChargeResolution {
  const consistent =
    provider.amount.amountMinor === payment.amountMinor &&
    provider.amount.currency === payment.currency &&
    provider.orderId === payment.orderId;

  if (consistent && provider.status === 'APPROVED') {
    return {
      paymentStatus: 'APPROVED',
      outcome: 'APPROVED',
      providerPaymentId: provider.paymentId,
      providerReference: provider.reference,
      authorizationCode: provider.authorizationCode,
    };
  }
  if (consistent && provider.status === 'REJECTED') {
    return {
      paymentStatus: 'REJECTED',
      outcome: 'REJECTED',
      providerPaymentId: provider.paymentId,
      providerReference: provider.reference,
      failureCode: provider.failureCode ?? 'CARD_DECLINED',
    };
  }
  return needsReview('PROVIDER_INVALID_RESPONSE');
}
