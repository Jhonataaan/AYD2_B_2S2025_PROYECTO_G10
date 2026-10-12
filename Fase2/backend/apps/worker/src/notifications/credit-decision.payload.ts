import {
  CREDIT_APPLICATION_DECIDED_EVENT_V1,
  CREDIT_PUBLIC_REASON_CODES,
  type CreditApplicationDecidedEventV1,
} from '@sgo/contracts';
import { OutboxJobError, type OutboxJobMessage } from '@sgo/outbox';

const EXPECTED_KEYS = [
  'eventType',
  'applicationId',
  'orderId',
  'decision',
  'policyVersion',
  'publicReasonCodes',
  'correlationId',
  'occurredAt',
] as const;

/** Valida el contrato sin aceptar destinatarios ni datos financieros adicionales. */
export function parseCreditDecisionPayload(
  job: OutboxJobMessage,
): CreditApplicationDecidedEventV1 {
  if (job.payloadVersion !== 1) {
    throw new OutboxJobError('UNSUPPORTED_PAYLOAD_VERSION');
  }

  const payload = job.payload;
  if (
    job.jobType !== CREDIT_APPLICATION_DECIDED_EVENT_V1 ||
    job.aggregateType !== 'CREDIT_APPLICATION' ||
    !payload ||
    Array.isArray(payload) ||
    Object.keys(payload).length !== EXPECTED_KEYS.length ||
    !EXPECTED_KEYS.every((key) => Object.hasOwn(payload, key)) ||
    payload.eventType !== CREDIT_APPLICATION_DECIDED_EVENT_V1 ||
    !isUuid(payload.applicationId) ||
    payload.applicationId !== job.aggregateId ||
    !isUuid(payload.orderId) ||
    (payload.decision !== 'APPROVED' && payload.decision !== 'REJECTED') ||
    !isBoundedText(payload.policyVersion, 40) ||
    !isBoundedText(payload.correlationId, 128) ||
    payload.correlationId !== job.correlationId ||
    !Array.isArray(payload.publicReasonCodes) ||
    payload.publicReasonCodes.length > CREDIT_PUBLIC_REASON_CODES.length ||
    new Set(payload.publicReasonCodes).size !==
      payload.publicReasonCodes.length ||
    !payload.publicReasonCodes.every((code) =>
      CREDIT_PUBLIC_REASON_CODES.some((allowed) => allowed === code),
    ) ||
    !isIsoTimestamp(payload.occurredAt)
  ) {
    throw new OutboxJobError('INVALID_JOB_PAYLOAD');
  }

  return payload as unknown as CreditApplicationDecidedEventV1;
}

function isUuid(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    )
  );
}

function isBoundedText(value: unknown, maxLength: number): value is string {
  return (
    typeof value === 'string' &&
    value.trim().length > 0 &&
    value.length <= maxLength
  );
}

function isIsoTimestamp(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const timestamp = new Date(value);
  return (
    !Number.isNaN(timestamp.getTime()) && timestamp.toISOString() === value
  );
}
