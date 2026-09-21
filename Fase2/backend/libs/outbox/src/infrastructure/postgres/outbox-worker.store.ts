import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { OutboxJobError } from '../../domain/outbox-job.error.js';
import {
  CLAIM_EXHAUSTED_LEASES_SQL,
  CLAIM_READY_JOBS_SQL,
  COMPLETE_JOB_SQL,
  DEAD_LETTER_EXHAUSTED_READY_SQL,
  FAIL_JOB_SQL,
  INSERT_ATTEMPTS_SQL,
  MARK_ATTEMPT_FAILED_SQL,
  MARK_ATTEMPT_SUCCEEDED_SQL,
  MARK_PRIOR_EXPIRED_ATTEMPTS_SQL,
  RENEW_JOB_LEASE_SQL,
} from './outbox-worker.queries.js';
import { extractReturnedRows } from './postgres-query-result.js';

export interface ClaimOutboxJobsOptions {
  batchSize: number;
  leaseDurationMs: number;
  maxAttempts: number;
  jobTypes: readonly string[];
}

export interface ClaimedOutboxJob {
  id: string;
  jobType: string;
  aggregateType: string;
  aggregateId: string;
  payloadVersion: number;
  payload: Record<string, unknown>;
  deduplicationKey: string;
  correlationId: string | null;
  attemptCount: number;
  attemptsInCycle: number;
  leaseToken: string;
  leaseExpiresAt: Date | string;
}

export interface OutboxFailurePolicy {
  maxAttempts: number;
  baseDelayMs: number;
  maxDelayMs: number;
}

export type OutboxFailureStatus = 'RETRY_SCHEDULED' | 'DEAD_LETTER';

export interface OutboxFailureResult {
  status: OutboxFailureStatus;
  attemptCount: number;
}

interface ClaimedOutboxJobRow {
  id: string;
  job_type: string;
  aggregate_type: string;
  aggregate_id: string;
  payload_version: number;
  payload: Record<string, unknown>;
  deduplication_key: string;
  correlation_id: string | null;
  attempt_count: number;
  attempts_in_cycle: number;
  lease_token: string;
  lease_expires_at: Date | string;
  previous_status: string;
}

interface AttemptCountRow {
  attempt_count: number;
}

interface ExpiringLeaseRow extends AttemptCountRow {
  id: string;
}

interface FailureRow extends AttemptCountRow {
  status: OutboxFailureStatus;
}

interface UpdatedAttemptRow {
  id: string;
}

@Injectable()
export class OutboxWorkerStore {
  constructor(private readonly dataSource: DataSource) {}

  async claimBatch(
    options: ClaimOutboxJobsOptions,
  ): Promise<ClaimedOutboxJob[]> {
    validatePositiveInteger(options.batchSize, 'batch size');
    validatePositiveInteger(options.leaseDurationMs, 'lease duration');
    validatePositiveInteger(options.maxAttempts, 'maximum attempts');
    const jobTypes = normalizeJobTypes(options.jobTypes);

    return this.dataSource.transaction(async (manager) => {
      const exhaustedLeases = extractReturnedRows<ExpiringLeaseRow>(
        await manager.query(CLAIM_EXHAUSTED_LEASES_SQL, [
          options.maxAttempts,
          options.batchSize,
          jobTypes,
        ]),
      );

      if (exhaustedLeases.length > 0) {
        const closedAttempts = extractReturnedRows<UpdatedAttemptRow>(
          await manager.query(MARK_PRIOR_EXPIRED_ATTEMPTS_SQL, [
            exhaustedLeases.map((row) => row.id),
            exhaustedLeases.map((row) => row.attempt_count),
          ]),
        );

        if (closedAttempts.length !== exhaustedLeases.length) {
          throw new Error(
            'Could not close every expired Outbox attempt at the retry limit.',
          );
        }
      }

      await manager.query(DEAD_LETTER_EXHAUSTED_READY_SQL, [
        options.maxAttempts,
        options.batchSize,
        jobTypes,
      ]);

      const claimedRows = extractReturnedRows<ClaimedOutboxJobRow>(
        await manager.query(CLAIM_READY_JOBS_SQL, [
          options.batchSize,
          options.leaseDurationMs,
          options.maxAttempts,
          jobTypes,
        ]),
      );

      if (claimedRows.length === 0) {
        return [];
      }

      const reclaimedRows = claimedRows.filter(
        (row) => row.previous_status === 'PROCESSING',
      );
      if (reclaimedRows.length > 0) {
        const closedAttempts = extractReturnedRows<UpdatedAttemptRow>(
          await manager.query(MARK_PRIOR_EXPIRED_ATTEMPTS_SQL, [
            reclaimedRows.map((row) => row.id),
            reclaimedRows.map((row) => row.attempt_count - 1),
          ]),
        );

        if (closedAttempts.length !== reclaimedRows.length) {
          throw new Error(
            'Could not close every expired Outbox attempt before reclaiming its job.',
          );
        }
      }

      const attempts = extractReturnedRows<UpdatedAttemptRow>(
        await manager.query(INSERT_ATTEMPTS_SQL, [
          claimedRows.map((row) => row.id),
          claimedRows.map((row) => row.attempt_count),
        ]),
      );

      if (attempts.length !== claimedRows.length) {
        throw new Error('Could not record every claimed Outbox attempt.');
      }

      return claimedRows.map(mapClaimedJob);
    });
  }

  async markSucceeded(jobId: string, leaseToken: string): Promise<boolean> {
    return this.dataSource.transaction(async (manager) => {
      const jobs = extractReturnedRows<AttemptCountRow>(
        await manager.query(COMPLETE_JOB_SQL, [jobId, leaseToken]),
      );
      const job = jobs[0];
      if (!job) {
        return false;
      }

      const attempts = extractReturnedRows<UpdatedAttemptRow>(
        await manager.query(MARK_ATTEMPT_SUCCEEDED_SQL, [
          jobId,
          job.attempt_count,
        ]),
      );
      if (attempts.length !== 1) {
        throw new Error('Could not finalize the current Outbox attempt.');
      }

      return true;
    });
  }

  async renewLease(
    jobId: string,
    leaseToken: string,
    leaseDurationMs: number,
  ): Promise<boolean> {
    validatePositiveInteger(leaseDurationMs, 'lease duration');
    const rows = extractReturnedRows<UpdatedAttemptRow>(
      await this.dataSource.query(RENEW_JOB_LEASE_SQL, [
        jobId,
        leaseToken,
        leaseDurationMs,
      ]),
    );
    return rows.length === 1;
  }

  async markFailed(
    jobId: string,
    leaseToken: string,
    error: unknown,
    policy: OutboxFailurePolicy,
  ): Promise<OutboxFailureResult | null> {
    validatePositiveInteger(policy.maxAttempts, 'maximum attempts');
    validatePositiveInteger(policy.baseDelayMs, 'base retry delay');
    validatePositiveInteger(policy.maxDelayMs, 'maximum retry delay');
    if (policy.baseDelayMs > policy.maxDelayMs) {
      throw new Error('Base retry delay cannot exceed maximum retry delay.');
    }

    const errorSanitized =
      error instanceof OutboxJobError ? error.code : 'UNEXPECTED_HANDLER_ERROR';
    return this.dataSource.transaction(async (manager) => {
      const jobs = extractReturnedRows<FailureRow>(
        await manager.query(FAIL_JOB_SQL, [
          jobId,
          leaseToken,
          policy.maxAttempts,
          policy.baseDelayMs,
          policy.maxDelayMs,
          errorSanitized,
        ]),
      );
      const job = jobs[0];
      if (!job) {
        return null;
      }

      const attempts = extractReturnedRows<UpdatedAttemptRow>(
        await manager.query(MARK_ATTEMPT_FAILED_SQL, [
          jobId,
          job.attempt_count,
          job.status,
          errorSanitized,
        ]),
      );
      if (attempts.length !== 1) {
        throw new Error('Could not finalize the current Outbox attempt.');
      }

      return { status: job.status, attemptCount: job.attempt_count };
    });
  }
}

function mapClaimedJob(row: ClaimedOutboxJobRow): ClaimedOutboxJob {
  return {
    id: row.id,
    jobType: row.job_type,
    aggregateType: row.aggregate_type,
    aggregateId: row.aggregate_id,
    payloadVersion: row.payload_version,
    payload: row.payload,
    deduplicationKey: row.deduplication_key,
    correlationId: row.correlation_id,
    attemptCount: row.attempt_count,
    attemptsInCycle: row.attempts_in_cycle,
    leaseToken: row.lease_token,
    leaseExpiresAt: row.lease_expires_at,
  };
}

function validatePositiveInteger(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new Error(`Outbox ${name} must be a positive safe integer.`);
  }
}

function normalizeJobTypes(jobTypes: readonly string[]): string[] {
  const normalized = [...new Set(jobTypes.map((jobType) => jobType.trim()))];
  if (normalized.length === 0 || normalized.some((jobType) => !jobType)) {
    throw new Error('Outbox claim requires at least one non-empty job type.');
  }
  return normalized;
}
