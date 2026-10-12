import { describe, expect, it } from 'vitest';
import { environmentValidationSchema } from './environment.validation.js';

describe('environmentValidationSchema', () => {
  it('provides safe defaults for the PostgreSQL Outbox worker', () => {
    const { error, value } = environmentValidationSchema.validate({
      JWT_SECRET: 'x'.repeat(64),
    });

    expect(error).toBeUndefined();
    expect(value).toMatchObject({
      OUTBOX_WORKER_POLL_INTERVAL_MS: 1_000,
      OUTBOX_WORKER_SHUTDOWN_TIMEOUT_MS: 30_000,
      OUTBOX_WORKER_BATCH_SIZE: 10,
      OUTBOX_WORKER_LEASE_DURATION_MS: 60_000,
      OUTBOX_WORKER_MAX_ATTEMPTS: 5,
      OUTBOX_WORKER_RETRY_BASE_DELAY_MS: 30_000,
      OUTBOX_WORKER_RETRY_MAX_DELAY_MS: 60_000,
    });
  });

  it('rejects retry maximum delays lower than the base delay', () => {
    const { error } = environmentValidationSchema.validate({
      JWT_SECRET: 'x'.repeat(64),
      OUTBOX_WORKER_RETRY_BASE_DELAY_MS: 10_000,
      OUTBOX_WORKER_RETRY_MAX_DELAY_MS: 5_000,
    });

    expect(error?.message).toContain(
      'OUTBOX_WORKER_RETRY_MAX_DELAY_MS" must be greater than or equal to ref:OUTBOX_WORKER_RETRY_BASE_DELAY_MS',
    );
  });
});
