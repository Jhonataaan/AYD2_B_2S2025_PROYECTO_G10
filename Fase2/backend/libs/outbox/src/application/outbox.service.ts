import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

export interface EnqueueOutboxJob {
  jobType: string;
  aggregateType: string;
  aggregateId: string;
  payloadVersion: number;
  payload: Record<string, unknown>;
  deduplicationKey: string;
  correlationId?: string;
}

interface OutboxJobId {
  id: string;
}

interface ExistingOutboxJob extends OutboxJobId {
  matches: boolean;
}

@Injectable()
export class OutboxService {
  async enqueue(
    transactionManager: EntityManager,
    job: EnqueueOutboxJob,
  ): Promise<string> {
    if (!transactionManager.queryRunner?.isTransactionActive) {
      throw new Error(
        'Outbox jobs must be enqueued with an active business transaction.',
      );
    }

    const jobType = job.jobType.trim();
    if (jobType.length === 0 || jobType.length > 160) {
      throw new Error('Outbox job type must contain 1 to 160 characters.');
    }

    if (
      !Number.isSafeInteger(job.payloadVersion) ||
      job.payloadVersion < 1 ||
      job.payloadVersion > 32767
    ) {
      throw new Error(
        'Outbox job payload version must be a positive SMALLINT.',
      );
    }

    const deduplicationKey = job.deduplicationKey.trim();
    if (deduplicationKey.length === 0 || deduplicationKey.length > 200) {
      throw new Error(
        'Outbox job deduplication key must contain 1 to 200 characters.',
      );
    }

    const payloadJson = JSON.stringify(job.payload);
    const rows = (await transactionManager.query(
      `
        INSERT INTO "integration"."outbox_jobs" (
          "job_type",
          "aggregate_type",
          "aggregate_id",
          "payload_version",
          "payload",
          "deduplication_key",
          "correlation_id"
        )
        VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7)
        ON CONFLICT ("job_type", "deduplication_key") DO NOTHING
        RETURNING "id";
      `,
      [
        jobType,
        job.aggregateType,
        job.aggregateId,
        job.payloadVersion,
        payloadJson,
        deduplicationKey,
        job.correlationId ?? null,
      ],
    )) as OutboxJobId[];

    const inserted = rows[0];
    if (inserted?.id) {
      return inserted.id;
    }

    const existingRows = (await transactionManager.query(
      `
        SELECT
          "id",
          (
            "aggregate_type" = $3
            AND "aggregate_id" = $4
            AND "payload_version" = $5
            AND "payload" = $6::jsonb
          ) AS "matches"
        FROM "integration"."outbox_jobs"
        WHERE "job_type" = $1
          AND "deduplication_key" = $2;
      `,
      [
        jobType,
        deduplicationKey,
        job.aggregateType,
        job.aggregateId,
        job.payloadVersion,
        payloadJson,
      ],
    )) as ExistingOutboxJob[];

    const existing = existingRows[0];
    if (!existing?.id) {
      throw new Error(
        'The existing outbox job disappeared during deduplication.',
      );
    }
    if (!existing.matches) {
      throw new Error(
        'Outbox job deduplication key was reused with a different payload.',
      );
    }

    return existing.id;
  }
}
