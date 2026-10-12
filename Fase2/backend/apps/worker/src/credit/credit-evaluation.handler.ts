import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import {
  CREDIT_EVALUATION_JOB_TYPE,
  CreditApplicationNotFoundError,
  CreditDecisionService,
  type CreditEvaluationJobPayload,
} from '@sgo/credit';
import {
  OutboxHandlerRegistry,
  OutboxJobError,
  type OutboxJobHandler,
  type OutboxJobMessage,
} from '@sgo/outbox';
import {
  OUTBOX_WORKER_OPTIONS,
  type OutboxWorkerOptions,
} from '../outbox/outbox-worker.options.js';

/**
 * Evalúa en segundo plano una solicitud de crédito pendiente. El ERP puede
 * tardar o caer sin afectar al checkout: el trabajo se reintenta con el
 * backoff del Outbox y, solo en el último intento, la solicitud se cierra.
 */
@Injectable()
export class CreditEvaluationHandler implements OutboxJobHandler {
  readonly jobType = CREDIT_EVALUATION_JOB_TYPE;

  constructor(
    private readonly decisions: CreditDecisionService,
    @Inject(OUTBOX_WORKER_OPTIONS)
    private readonly workerOptions: OutboxWorkerOptions,
  ) {}

  async handle(
    job: OutboxJobMessage,
    context: { signal: AbortSignal },
  ): Promise<void> {
    const payload = this.parsePayload(job);

    let result: Awaited<ReturnType<CreditDecisionService['evaluate']>>;
    try {
      result = await this.decisions.evaluate(payload.applicationId, {
        context: { correlationId: job.correlationId ?? job.id },
        isFinalAttempt: job.attemptsInCycle >= this.workerOptions.maxAttempts,
      });
    } catch (error) {
      if (error instanceof CreditApplicationNotFoundError) {
        throw new OutboxJobError('INVALID_JOB_PAYLOAD');
      }
      if (error instanceof OutboxJobError) throw error;
      throw new OutboxJobError(
        context.signal.aborted ? 'PROVIDER_UNAVAILABLE' : 'HANDLER_ERROR',
      );
    }

    // El ERP no pudo evaluar: Outbox reintenta con espera creciente.
    if (result.outcome === 'RETRY') {
      throw new OutboxJobError('PROVIDER_UNAVAILABLE');
    }
  }

  private parsePayload(job: OutboxJobMessage): CreditEvaluationJobPayload {
    if (job.payloadVersion !== 1) {
      throw new OutboxJobError('UNSUPPORTED_PAYLOAD_VERSION');
    }
    if (
      job.jobType !== this.jobType ||
      job.aggregateType !== 'CREDIT_APPLICATION'
    ) {
      throw new OutboxJobError('INVALID_JOB_PAYLOAD');
    }

    const payload = job.payload as Record<string, unknown>;
    if (
      Object.keys(payload).length !== 2 ||
      !isUuid(payload.applicationId) ||
      payload.applicationId !== job.aggregateId ||
      !isUuid(payload.orderId)
    ) {
      throw new OutboxJobError('INVALID_JOB_PAYLOAD');
    }
    return payload as CreditEvaluationJobPayload;
  }
}

@Injectable()
export class CreditEvaluationHandlerRegistrar implements OnModuleInit {
  constructor(
    private readonly registry: OutboxHandlerRegistry,
    private readonly handler: CreditEvaluationHandler,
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
