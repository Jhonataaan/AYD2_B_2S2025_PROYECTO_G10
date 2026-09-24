export const OUTBOX_JOB_STATUSES = [
  'PENDING',
  'PROCESSING',
  'RETRY_SCHEDULED',
  'SUCCESS',
  'DEAD_LETTER',
] as const;

export type OutboxJobStatus = (typeof OUTBOX_JOB_STATUSES)[number];
