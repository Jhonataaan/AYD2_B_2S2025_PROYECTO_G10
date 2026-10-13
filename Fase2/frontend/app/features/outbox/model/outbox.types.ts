export const OUTBOX_JOB_STATUSES = [
  'PENDING',
  'PROCESSING',
  'RETRY_SCHEDULED',
  'SUCCESS',
  'DEAD_LETTER',
] as const;

export type OutboxJobStatus = (typeof OUTBOX_JOB_STATUSES)[number];

export const OUTBOX_JOB_ATTEMPT_STATUSES = [
  'PROCESSING',
  'SUCCESS',
  'RETRY_SCHEDULED',
  'DEAD_LETTER',
  'LEASE_EXPIRED',
] as const;

export type OutboxJobAttemptStatus =
  (typeof OUTBOX_JOB_ATTEMPT_STATUSES)[number];

export interface OutboxJobSummary {
  id: string;
  jobType: string;
  aggregateType: string;
  aggregateId: string;
  correlationId: string | null;
  status: OutboxJobStatus;
  attemptCount: number;
  nextAttemptAt: string;
  lastErrorSanitized: string | null;
  createdAt: string;
  updatedAt: string;
  processedAt: string | null;
}

export interface OutboxJobDetail extends OutboxJobSummary {
  payloadVersion: number;
  leaseExpiresAt: string | null;
  payload?: SafeOutboxPayload;
}

/** Proyecciones seguras devueltas por el backend; no representan el payload bruto. */
export type SafeOutboxPayload =
  | {
      applicationId: string;
      orderId: string;
      decision: 'APPROVED' | 'REJECTED';
      occurredAt: string;
    }
  | {
      statusHistoryId: string;
      orderId: string;
      orderNumber: string;
      previousStatus: string;
      newStatus: string;
    }
  | {
      orderId: string;
      orderNumber: string;
      occurredAt: string;
      total: {
        amountMinor: number;
        currency: string;
      };
    }
  | {
      paymentId: string;
      orderId: string;
    }
  | {
      paymentId: string;
      orderId: string;
      previousStatus: 'PENDING' | 'UNKNOWN';
      newStatus: 'UNKNOWN' | 'REJECTED';
    };

export interface OutboxJobsPage {
  items: OutboxJobSummary[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  pageLimitReached: boolean;
}

export interface OutboxJobAttemptSummary {
  attemptNumber: number;
  status: OutboxJobAttemptStatus;
  startedAt: string;
  finishedAt: string | null;
  errorSanitized: string | null;
}

export interface OutboxPanelMetrics {
  pendingCount: number;
  retryScheduledCount: number;
  retryAttemptCount: number;
  deadLetterCount: number;
  oldestActiveJobCreatedAt: string | null;
  asOf: string;
}

export interface OutboxReprocessReceipt {
  jobId: string;
  requestId: string;
  requestedAt: string;
}

export interface OutboxJobsFilters {
  page: number;
  pageSize: number;
  status?: OutboxJobStatus;
  jobType?: string;
  aggregateId?: string;
  createdFrom?: string;
  createdBefore?: string;
}
