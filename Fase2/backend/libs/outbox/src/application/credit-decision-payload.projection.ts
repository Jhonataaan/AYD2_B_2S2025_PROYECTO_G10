import { CREDIT_APPLICATION_DECIDED_EVENT_V1 } from '@sgo/contracts/credit/credit-events.contracts.js';
import { CREDIT_PUBLIC_REASON_CODES } from '@sgo/contracts/credit/credit-eligibility.contracts.js';

export interface SafeCreditDecisionPayload {
  applicationId: string;
  orderId: string;
  decision: 'APPROVED' | 'REJECTED';
  occurredAt: string;
}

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

/** El panel técnico recibe solo referencias, decisión y fecha; nunca el historial financiero. */
export function projectCreditDecisionPayload(
  aggregateId: string,
  payload: unknown,
): SafeCreditDecisionPayload | null {
  if (
    typeof payload !== 'object' ||
    payload === null ||
    Array.isArray(payload)
  ) {
    return null;
  }
  const value = payload as Record<string, unknown>;
  if (
    Object.keys(value).length !== EXPECTED_KEYS.length ||
    !EXPECTED_KEYS.every((key) => Object.hasOwn(value, key)) ||
    value.eventType !== CREDIT_APPLICATION_DECIDED_EVENT_V1 ||
    !isUuid(value.applicationId) ||
    value.applicationId !== aggregateId ||
    !isUuid(value.orderId) ||
    (value.decision !== 'APPROVED' && value.decision !== 'REJECTED') ||
    !isBoundedText(value.policyVersion, 40) ||
    !isBoundedText(value.correlationId, 128) ||
    !Array.isArray(value.publicReasonCodes) ||
    value.publicReasonCodes.length > CREDIT_PUBLIC_REASON_CODES.length ||
    new Set(value.publicReasonCodes).size !== value.publicReasonCodes.length ||
    !value.publicReasonCodes.every((code) =>
      CREDIT_PUBLIC_REASON_CODES.some((allowed) => allowed === code),
    ) ||
    !isIsoTimestamp(value.occurredAt)
  ) {
    return null;
  }
  return {
    applicationId: value.applicationId,
    orderId: value.orderId,
    decision: value.decision,
    occurredAt: value.occurredAt,
  };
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
