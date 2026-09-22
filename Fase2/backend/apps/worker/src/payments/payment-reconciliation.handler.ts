import { Injectable, type OnModuleInit } from '@nestjs/common';
import {
  PAYMENT_RECONCILIATION_JOB_TYPE,
  type PaymentReconciliationJobPayload,
} from '@sgo/contracts';
import {
  OutboxHandlerRegistry,
  OutboxJobError,
  type OutboxJobHandler,
  type OutboxJobMessage,
} from '@sgo/outbox';
import {
  PaymentReconciliationService,
  ReconciliationPaymentNotFoundError,
} from '@sgo/payments';

/**
 * Cola de contingencia de cobros: concilia con PayKlik un cobro cuyo resultado
 * quedó desconocido. Es idempotente; un cobro ya resuelto termina sin cambios y
 * el proveedor recibe siempre la misma llave `payment:<id>`.
 */
@Injectable()
export class PaymentReconciliationHandler implements OutboxJobHandler {
  readonly jobType = PAYMENT_RECONCILIATION_JOB_TYPE;

  constructor(private readonly reconciliation: PaymentReconciliationService) {}

  async handle(
    job: OutboxJobMessage,
    context: { signal: AbortSignal },
  ): Promise<void> {
    const payload = this.parsePayload(job);

    let result: Awaited<ReturnType<PaymentReconciliationService['reconcile']>>;
    try {
      result = await this.reconciliation.reconcile(payload.paymentId, {
        trigger: 'WORKER',
        correlationId: job.correlationId ?? job.id,
        signal: context.signal,
      });
    } catch (error) {
      if (error instanceof ReconciliationPaymentNotFoundError) {
        throw new OutboxJobError('INVALID_JOB_PAYLOAD');
      }
      if (error instanceof OutboxJobError) throw error;
      throw new OutboxJobError(
        context.signal.aborted ? 'PROVIDER_UNAVAILABLE' : 'HANDLER_ERROR',
      );
    }

    switch (result.outcome) {
      case 'APPROVED':
      case 'REJECTED':
      case 'ALREADY_RESOLVED':
        return;
      case 'STILL_UNKNOWN':
        // La pasarela sigue sin responder: Outbox reintenta con backoff.
        throw new OutboxJobError(
          result.errorCode === 'PROVIDER_TIMEOUT'
            ? 'PROVIDER_TIMEOUT'
            : 'PROVIDER_UNAVAILABLE',
        );
      case 'NEEDS_REVIEW':
        // Al agotar los reintentos queda en DEAD_LETTER para que Finanzas lo revise.
        throw new OutboxJobError('PROVIDER_INVALID_RESPONSE');
      case 'IN_PROGRESS':
        throw new OutboxJobError('HANDLER_ERROR');
    }
  }

  private parsePayload(job: OutboxJobMessage): PaymentReconciliationJobPayload {
    if (job.payloadVersion !== 1) {
      throw new OutboxJobError('UNSUPPORTED_PAYLOAD_VERSION');
    }
    if (job.jobType !== this.jobType || job.aggregateType !== 'PAYMENT') {
      throw new OutboxJobError('INVALID_JOB_PAYLOAD');
    }

    const payload = job.payload as Record<string, unknown>;
    if (
      Object.keys(payload).length !== 2 ||
      !isUuid(payload.paymentId) ||
      payload.paymentId !== job.aggregateId ||
      !isUuid(payload.orderId)
    ) {
      throw new OutboxJobError('INVALID_JOB_PAYLOAD');
    }
    return payload as PaymentReconciliationJobPayload;
  }
}

@Injectable()
export class PaymentReconciliationHandlerRegistrar implements OnModuleInit {
  constructor(
    private readonly registry: OutboxHandlerRegistry,
    private readonly handler: PaymentReconciliationHandler,
  ) {}

  onModuleInit(): void {
    this.registry.register(this.handler);
  }
}

function isUuid(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    )
  );
}
