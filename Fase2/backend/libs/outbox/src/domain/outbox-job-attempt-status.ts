export const OUTBOX_JOB_ATTEMPT_STATUSES = [
  'PROCESSING',
  'SUCCESS',
  'RETRY_SCHEDULED',
  'DEAD_LETTER',
  'LEASE_EXPIRED',
] as const;

export type OutboxJobAttemptStatus =
  (typeof OUTBOX_JOB_ATTEMPT_STATUSES)[number];
