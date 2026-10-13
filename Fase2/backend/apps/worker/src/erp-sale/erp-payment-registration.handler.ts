import { Injectable, Logger } from '@nestjs/common';
import {
  ERP_PAYMENT_REGISTRATION_JOB_TYPE,
  type ErpPaymentRegistrationJobPayload,
} from '@sgo/contracts';
import {
  OutboxJobError,
  type OutboxJobHandler,
  type OutboxJobMessage,
} from '@sgo/outbox';
import { ErpSaleHttpAdapter } from './erp-sale-http.adapter.js';

@Injectable()
export class ErpPaymentRegistrationHandler implements OutboxJobHandler {
  readonly jobType = ERP_PAYMENT_REGISTRATION_JOB_TYPE;
  private readonly logger = new Logger(ErpPaymentRegistrationHandler.name);

  constructor(private readonly adapter: ErpSaleHttpAdapter) {}

  async handle(job: OutboxJobMessage, context: { signal: AbortSignal }): Promise<void> {
    const payload = this.parsePayload(job);
    const outcome = await this.adapter.registerPayment(
      payload.customerId,
      { orderId: payload.orderId, paidAt: payload.paidAt },
      context.signal,
    );
    switch (outcome.kind) {
      case 'ACKED':
        this.logger.log(`Pago de orden ${payload.orderId} registrado en ERP${outcome.duplicate ? ' (duplicado).' : '.'}`);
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

  private parsePayload(job: OutboxJobMessage): ErpPaymentRegistrationJobPayload {
    const payload = job.payload;
    if (
      job.payloadVersion !== 1 ||
      job.jobType !== this.jobType ||
      job.aggregateType !== 'ORDER' ||
      !payload ||
      typeof payload !== 'object' ||
      Object.keys(payload).length !== 3 ||
      typeof payload.orderId !== 'string' ||
      payload.orderId !== job.aggregateId ||
      typeof payload.customerId !== 'string' ||
      !payload.customerId.trim() ||
      typeof payload.paidAt !== 'string' ||
      Number.isNaN(Date.parse(payload.paidAt))
    ) {
      throw new OutboxJobError('INVALID_JOB_PAYLOAD');
    }
    return payload as unknown as ErpPaymentRegistrationJobPayload;
  }
}
