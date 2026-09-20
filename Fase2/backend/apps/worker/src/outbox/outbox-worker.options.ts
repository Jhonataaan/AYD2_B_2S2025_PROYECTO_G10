export interface OutboxWorkerOptions {
  pollIntervalMs: number;
  shutdownTimeoutMs: number;
  batchSize: number;
  leaseDurationMs: number;
  maxAttempts: number;
  retryBaseDelayMs: number;
  retryMaxDelayMs: number;
}

export const OUTBOX_WORKER_OPTIONS = Symbol('OUTBOX_WORKER_OPTIONS');
