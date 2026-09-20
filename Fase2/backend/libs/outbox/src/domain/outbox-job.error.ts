export const OUTBOX_ERROR_CODES = [
  'INVALID_JOB_PAYLOAD',
  'UNSUPPORTED_PAYLOAD_VERSION',
  'PROVIDER_TIMEOUT',
  'PROVIDER_UNAVAILABLE',
  'PROVIDER_REJECTED',
  'PROVIDER_INVALID_RESPONSE',
  'HANDLER_ERROR',
  'LEASE_EXPIRED',
  'LEASE_EXPIRED_MAX_ATTEMPTS',
  'MAX_ATTEMPTS_REACHED',
] as const;

export type OutboxErrorCode = (typeof OUTBOX_ERROR_CODES)[number];

const OUTBOX_ERROR_CODE_SET: ReadonlySet<string> = new Set(OUTBOX_ERROR_CODES);

export class OutboxJobError extends Error {
  constructor(readonly code: OutboxErrorCode) {
    if (!OUTBOX_ERROR_CODE_SET.has(code)) {
      throw new Error(
        'Outbox error code is not in the safe error-code allowlist.',
      );
    }

    super(code);
    this.name = OutboxJobError.name;
  }
}
