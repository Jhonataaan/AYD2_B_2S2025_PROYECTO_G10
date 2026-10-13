import { Injectable } from '@nestjs/common';
import { CREDIT_APPLICATION_DECIDED_EVENT_V1 } from '@sgo/contracts';
import { CreditStore } from '@sgo/credit';
import {
  OutboxJobError,
  type OutboxJobHandler,
  type OutboxJobMessage,
} from '@sgo/outbox';
import { parseCreditDecisionPayload } from './credit-decision.payload.js';
import { NotificationDeliveryService } from './notification-delivery.service.js';

/** Consume la decisión confirmada; no evalúa crédito ni cambia el pedido. */
@Injectable()
export class CreditDecisionNotificationHandler implements OutboxJobHandler {
  readonly jobType = CREDIT_APPLICATION_DECIDED_EVENT_V1;

  constructor(
    private readonly creditStore: CreditStore,
    private readonly notificationDelivery: NotificationDeliveryService,
  ) {}

  async handle(
    job: OutboxJobMessage,
    context: { signal: AbortSignal },
  ): Promise<void> {
    const payload = parseCreditDecisionPayload(job);
    const application = await this.creditStore.findById(payload.applicationId);

    // El destinatario viene del registro persistido, nunca del payload externo.
    if (
      !application ||
      application.orderId !== payload.orderId ||
      application.status !== payload.decision ||
      application.policyVersion !== payload.policyVersion ||
      application.decidedAt?.toISOString() !== payload.occurredAt ||
      application.publicReasonCodes.length !==
        payload.publicReasonCodes.length ||
      !application.publicReasonCodes.every((code) =>
        payload.publicReasonCodes.includes(code),
      )
    ) {
      throw new OutboxJobError('INVALID_JOB_PAYLOAD');
    }

    await this.notificationDelivery.deliver({
      userId: application.customerId,
      orderId: application.orderId,
      eventType:
        payload.decision === 'APPROVED' ? 'CREDIT_APPROVED' : 'CREDIT_REJECTED',
      payloadVersion: job.payloadVersion,
      template: 'credit-decision-v1',
      variables: {
        applicationId: application.id,
        decision: payload.decision,
        message:
          payload.decision === 'APPROVED'
            ? 'Tu solicitud de crédito fue aprobada.'
            : 'Tu solicitud de crédito fue rechazada. Consulta el detalle de tu pedido.',
      },
      // Conservar el trabajo original mantiene la deduplicación por evento/canal.
      job,
      signal: context.signal,
    });
  }
}
