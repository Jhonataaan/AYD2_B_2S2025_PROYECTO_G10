import { Injectable, Logger } from '@nestjs/common';
import {
  ERP_SALE_REGISTRATION_JOB_TYPE,
  type ErpSaleRegistrationJobPayload,
} from '@sgo/contracts';
import {
  OutboxJobError,
  type OutboxJobHandler,
  type OutboxJobMessage,
} from '@sgo/outbox';
import { ErpSaleHttpAdapter } from './erp-sale-http.adapter.js';

@Injectable()
export class ErpSaleRegistrationHandler implements OutboxJobHandler {
  readonly jobType = ERP_SALE_REGISTRATION_JOB_TYPE;
  private readonly logger = new Logger(ErpSaleRegistrationHandler.name);

  constructor(private readonly adapter: ErpSaleHttpAdapter) {}

  async handle(
    job: OutboxJobMessage,
    context: { signal: AbortSignal },
  ): Promise<void> {
    const payload = this.parsePayload(job);

    const outcome = await this.adapter.registerSale(
      payload.customerId,
      {
        orderId: payload.orderId,
        amountMinor: payload.amountMinor,
        currency: payload.currency,
        occurredAt: payload.occurredAt,
      },
      context.signal,
    );

    switch (outcome.kind) {
      case 'ACKED':
        this.logger.log(
          `Venta de orden ${payload.orderId} registrada para cliente ${payload.customerId}` +
            (outcome.duplicate ? ' (reintento idempotente).' : '.'),
        );
        return;
      case 'TIMEOUT':
        throw new OutboxJobError('PROVIDER_TIMEOUT');
      case 'UNAVAILABLE':
        throw new OutboxJobError('PROVIDER_UNAVAILABLE');
      case 'REJECTED':
        throw new OutboxJobError('PROVIDER_REJECTED');
      case 'INVALID_RESPONSE':
        throw new OutboxJobError('PROVIDER_INVALID_RESPONSE');
    }
  }

  private parsePayload(job: OutboxJobMessage): ErpSaleRegistrationJobPayload {
    const payload = job.payload;
    if (job.payloadVersion !== 1) {
      throw new OutboxJobError('UNSUPPORTED_PAYLOAD_VERSION');
    }
    if (
      job.jobType !== this.jobType ||
      job.aggregateType !== 'ORDER' ||
      !payload ||
      typeof payload !== 'object' ||
      Object.keys(payload).length !== 5 ||
      !isNonEmptyString(payload.orderId) ||
      payload.orderId !== job.aggregateId ||
      !isNonEmptyString(payload.customerId) ||
      typeof payload.amountMinor !== 'number' ||
      !Number.isSafeInteger(payload.amountMinor) ||
      payload.amountMinor <= 0 ||
      !isCurrency(payload.currency) ||
      !isIsoInstant(payload.occurredAt)
    ) {
      throw new OutboxJobError('INVALID_JOB_PAYLOAD');
    }
    return payload as unknown as ErpSaleRegistrationJobPayload;
  }
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isCurrency(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Z]{3}$/.test(value);
}

function isIsoInstant(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value) &&
    !Number.isNaN(Date.parse(value))
  );
}
