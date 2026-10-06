export const CLAIM_EXHAUSTED_LEASES_SQL = `
  WITH candidates AS (
    SELECT "id", "attempt_count"
    FROM "integration"."outbox_jobs"
    WHERE "status" = 'PROCESSING'
      AND "lease_expires_at" <= clock_timestamp()
      AND "attempts_in_cycle" >= $1
      AND "job_type" = ANY($3::text[])
    ORDER BY "lease_expires_at", "created_at", "id"
    FOR UPDATE SKIP LOCKED
    LIMIT $2
  )
  UPDATE "integration"."outbox_jobs" AS job
  SET
    "status" = 'DEAD_LETTER',
    "lease_token" = NULL,
    "lease_expires_at" = NULL,
    "last_error_sanitized" = 'LEASE_EXPIRED_MAX_ATTEMPTS',
    "updated_at" = clock_timestamp()
  FROM candidates
  WHERE job."id" = candidates."id"
  RETURNING candidates."id", candidates."attempt_count";
`;

export const DEAD_LETTER_EXHAUSTED_READY_SQL = `
  WITH candidates AS (
    SELECT "id"
    FROM "integration"."outbox_jobs"
    WHERE "status" IN ('PENDING', 'RETRY_SCHEDULED')
      AND "attempts_in_cycle" >= $1
      AND "job_type" = ANY($3::text[])
    ORDER BY "next_attempt_at", "created_at", "id"
    FOR UPDATE SKIP LOCKED
    LIMIT $2
  )
  UPDATE "integration"."outbox_jobs" AS job
  SET
    "status" = 'DEAD_LETTER',
    "last_error_sanitized" = 'MAX_ATTEMPTS_REACHED',
    "updated_at" = clock_timestamp()
  FROM candidates
  WHERE job."id" = candidates."id"
  RETURNING job."id";
`;

export const CLAIM_READY_JOBS_SQL = `
  WITH candidates AS (
    SELECT "id", "status" AS "previous_status"
    FROM "integration"."outbox_jobs"
    WHERE (
      (
        "status" IN ('PENDING', 'RETRY_SCHEDULED')
        AND "next_attempt_at" <= clock_timestamp()
      )
      OR (
        "status" = 'PROCESSING'
        AND "lease_expires_at" <= clock_timestamp()
      )
    )
      AND "attempts_in_cycle" < $3
      AND "job_type" = ANY($4::text[])
    ORDER BY
      CASE
        WHEN "status" = 'PROCESSING' THEN "lease_expires_at"
        ELSE "next_attempt_at"
      END,
      "created_at",
      "id"
    FOR UPDATE SKIP LOCKED
    LIMIT $1
  )
  UPDATE "integration"."outbox_jobs" AS job
  SET
    "status" = 'PROCESSING',
    "attempt_count" = job."attempt_count" + 1,
    "attempts_in_cycle" = job."attempts_in_cycle" + 1,
    "lease_token" = gen_random_uuid(),
    "lease_expires_at" = clock_timestamp() + ($2 * INTERVAL '1 millisecond'),
    "updated_at" = clock_timestamp()
  FROM candidates
  WHERE job."id" = candidates."id"
  RETURNING
    job."id",
    job."job_type",
    job."aggregate_type",
    job."aggregate_id",
    job."payload_version",
    job."payload",
    job."deduplication_key",
    job."correlation_id",
    job."attempt_count",
    job."attempts_in_cycle",
    job."lease_token",
    job."lease_expires_at",
    candidates."previous_status";
`;

export const MARK_PRIOR_EXPIRED_ATTEMPTS_SQL = `
  UPDATE "integration"."outbox_job_attempts" AS attempt
  SET
    "status" = 'LEASE_EXPIRED',
    "finished_at" = clock_timestamp(),
    "error_sanitized" = 'LEASE_EXPIRED'
  FROM unnest($1::uuid[], $2::integer[])
    AS expired("job_id", "attempt_number")
  WHERE attempt."job_id" = expired."job_id"
    AND attempt."attempt_number" = expired."attempt_number"
    AND attempt."status" = 'PROCESSING'
  RETURNING attempt."id";
`;

export const INSERT_ATTEMPTS_SQL = `
  INSERT INTO "integration"."outbox_job_attempts" (
    "job_id",
    "attempt_number"
  )
  SELECT job_id, attempt_number
  FROM unnest($1::uuid[], $2::integer[])
    AS claimed(job_id, attempt_number)
  RETURNING "id";
`;

export const COMPLETE_JOB_SQL = `
  UPDATE "integration"."outbox_jobs"
  SET
    "status" = 'SUCCESS',
    "processed_at" = clock_timestamp(),
    "last_error_sanitized" = NULL,
    "lease_token" = NULL,
    "lease_expires_at" = NULL,
    "updated_at" = clock_timestamp()
  WHERE "id" = $1
    AND "status" = 'PROCESSING'
    AND "lease_token" = $2
    AND "lease_expires_at" > clock_timestamp()
  RETURNING "attempt_count";
`;

export const RENEW_JOB_LEASE_SQL = `
  UPDATE "integration"."outbox_jobs"
  SET
    "lease_expires_at" = clock_timestamp() + ($3 * INTERVAL '1 millisecond'),
    "updated_at" = clock_timestamp()
  WHERE "id" = $1
    AND "status" = 'PROCESSING'
    AND "lease_token" = $2
    AND "lease_expires_at" > clock_timestamp()
  RETURNING "id";
`;

export const MARK_ATTEMPT_SUCCEEDED_SQL = `
  UPDATE "integration"."outbox_job_attempts"
  SET "status" = 'SUCCESS', "finished_at" = clock_timestamp()
  WHERE "job_id" = $1
    AND "attempt_number" = $2
    AND "status" = 'PROCESSING'
  RETURNING "id";
`;

export const FAIL_JOB_SQL = `
  UPDATE "integration"."outbox_jobs"
  SET
    "status" = CASE
      WHEN "attempts_in_cycle" >= $3 THEN 'DEAD_LETTER'
      ELSE 'RETRY_SCHEDULED'
    END,
    "next_attempt_at" = CASE
      WHEN "attempts_in_cycle" >= $3 THEN "next_attempt_at"
      ELSE clock_timestamp() + (
        -- Jitter igual: evita esperas casi inmediatas y conserva variación aleatoria.
        (0.5 + random() * 0.5) * LEAST(
          $4::double precision * POWER(
            2::double precision,
            LEAST("attempts_in_cycle" - 1, 30)
          ),
          $5::double precision
        )
      ) * INTERVAL '1 millisecond'
    END,
    "lease_token" = NULL,
    "lease_expires_at" = NULL,
    "last_error_sanitized" = $6,
    "updated_at" = clock_timestamp()
  WHERE "id" = $1
    AND "status" = 'PROCESSING'
    AND "lease_token" = $2
    AND "lease_expires_at" > clock_timestamp()
  RETURNING "attempt_count", "status";
`;

export const MARK_ATTEMPT_FAILED_SQL = `
  UPDATE "integration"."outbox_job_attempts"
  SET
    "status" = $3,
    "finished_at" = clock_timestamp(),
    "error_sanitized" = $4
  WHERE "job_id" = $1
    AND "attempt_number" = $2
    AND "status" = 'PROCESSING'
  RETURNING "id";
`;
