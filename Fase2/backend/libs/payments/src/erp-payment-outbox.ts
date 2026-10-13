import type { EntityManager } from 'typeorm';
import {
  ERP_PAYMENT_REGISTRATION_JOB_TYPE,
  erpPaymentRegistrationDeduplicationKey,
  type ErpPaymentRegistrationJobPayload,
} from '@sgo/contracts';
import type { OutboxService } from '@sgo/outbox';

/** Encola la señal de pago únicamente dentro de la transacción que lo aprueba. */
export async function enqueueErpPayment(
  outbox: OutboxService,
  manager: EntityManager,
  input: {
    orderId: string;
    userId: string;
    paidAt: string;
    correlationId: string;
  },
): Promise<void> {
  const profiles: Array<{ id: string }> = await manager.query(
    `SELECT "id" FROM "identity"."customers" WHERE "user_id" = $1`,
    [input.userId],
  );
  // Checkout usa el id del perfil si existe; sin perfil usa el id del usuario.
  const customerId = profiles[0]?.id ?? input.userId;
  const payload: ErpPaymentRegistrationJobPayload = {
    orderId: input.orderId,
    customerId,
    paidAt: input.paidAt,
  };
  await outbox.enqueue(manager, {
    jobType: ERP_PAYMENT_REGISTRATION_JOB_TYPE,
    aggregateType: 'ORDER',
    aggregateId: input.orderId,
    payloadVersion: 1,
    payload,
    deduplicationKey: erpPaymentRegistrationDeduplicationKey(input.orderId),
    correlationId: input.correlationId,
  });
}
