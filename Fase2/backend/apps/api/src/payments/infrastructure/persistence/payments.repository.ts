import { Injectable } from '@nestjs/common';
import { DataSource, QueryRunner } from 'typeorm';
import type {
  ChannelName,
  PaymentAttemptKind,
  PaymentAttemptStatus,
  PaymentMethod,
  PaymentStatus,
} from '@sgo/contracts';
import {
  PAYMENT_RECONCILIATION_JOB_TYPE,
  PAYMENT_STATUS_NOTIFICATION_JOB_TYPE,
  paymentReconciliationDeduplicationKey,
  paymentStatusNotificationDeduplicationKey,
  type PaymentStatusNotificationPayload,
  type PaymentReconciliationJobPayload,
} from '@sgo/contracts';
import { OutboxService } from '@sgo/outbox';
import { enqueueErpPayment } from '@sgo/payments';
import {
  ACTIVE_PAYMENT_STATUSES,
  type PaymentAttemptRecord,
  type PaymentRecord,
} from '../../domain/payment.js';
import {
  ActivePaymentExistsError,
  PaymentIdempotencyConflictError,
  PaymentStateConflictError,
  type NewPaymentInput,
  type PaymentsRepositoryPort,
  type ResolveChargeInput,
  type ResolveRefundInput,
  type StartRefundInput,
} from '../../application/ports/payments-repository.port.js';

interface PaymentRow {
  id: string;
  order_id: string;
  customer_id: string;
  channel: ChannelName;
  method: PaymentMethod;
  amount_minor: string;
  currency: string;
  status: PaymentStatus;
  idempotency_key: string;
  request_fingerprint: string;
  payment_token: string | null;
  provider_payment_id: string | null;
  provider_reference: string | null;
  authorization_code: string | null;
  failure_code: string | null;
  refunded_amount_minor: string;
  created_at: Date;
  updated_at: Date;
}

interface AttemptRow {
  id: string;
  payment_id: string;
  kind: PaymentAttemptKind;
  attempt_number: number;
  operation_key: string;
  provider_idempotency_key: string;
  amount_minor: string;
  currency: string;
  status: PaymentAttemptStatus;
  provider_reference: string | null;
  error_code: string | null;
  actor_id: string | null;
  channel: ChannelName;
  correlation_id: string;
  started_at: Date;
  finished_at: Date | null;
}

const ACTIVE_STATUSES_SQL = ACTIVE_PAYMENT_STATUSES.map(
  (status) => `'${status}'`,
).join(', ');

@Injectable()
export class PaymentsRepository implements PaymentsRepositoryPort {
  constructor(
    private readonly dataSource: DataSource,
    private readonly outbox: OutboxService,
  ) {}

  async findById(paymentId: string): Promise<PaymentRecord | null> {
    const rows: PaymentRow[] = await this.dataSource.query(
      `SELECT * FROM "payments"."payments" WHERE "id" = $1 LIMIT 1`,
      [paymentId],
    );
    return rows[0] ? mapPayment(rows[0]) : null;
  }

  async findByIdempotencyKey(
    idempotencyKey: string,
  ): Promise<PaymentRecord | null> {
    const rows: PaymentRow[] = await this.dataSource.query(
      `SELECT * FROM "payments"."payments" WHERE "idempotency_key" = $1 LIMIT 1`,
      [idempotencyKey],
    );
    return rows[0] ? mapPayment(rows[0]) : null;
  }

  async findActiveByOrderId(orderId: string): Promise<PaymentRecord | null> {
    const rows: PaymentRow[] = await this.dataSource.query(
      `SELECT * FROM "payments"."payments"
        WHERE "order_id" = $1 AND "status" IN (${ACTIVE_STATUSES_SQL})
        LIMIT 1`,
      [orderId],
    );
    return rows[0] ? mapPayment(rows[0]) : null;
  }

  async listByOrderId(orderId: string): Promise<PaymentRecord[]> {
    const rows: PaymentRow[] = await this.dataSource.query(
      `SELECT * FROM "payments"."payments"
        WHERE "order_id" = $1 ORDER BY "created_at" DESC`,
      [orderId],
    );
    return rows.map(mapPayment);
  }

  async listAttempts(paymentId: string): Promise<PaymentAttemptRecord[]> {
    const rows: AttemptRow[] = await this.dataSource.query(
      `SELECT * FROM "payments"."payment_attempts"
        WHERE "payment_id" = $1 ORDER BY "started_at" ASC, "attempt_number" ASC`,
      [paymentId],
    );
    return rows.map(mapAttempt);
  }

  async createPaymentWithAttempt(
    input: NewPaymentInput,
  ): Promise<{ payment: PaymentRecord; attempt: PaymentAttemptRecord }> {
    return this.inTransaction(async (queryRunner) => {
      try {
        const paymentRows: PaymentRow[] = await queryRunner.query(
          `INSERT INTO "payments"."payments" (
             "id", "order_id", "customer_id", "channel", "method", "amount_minor",
             "currency", "status", "idempotency_key", "request_fingerprint", "payment_token"
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'PENDING', $8, $9, $10)
           RETURNING *`,
          [
            input.paymentId,
            input.orderId,
            input.customerId,
            input.channel,
            input.method,
            input.amountMinor,
            input.currency,
            input.idempotencyKey,
            input.requestFingerprint,
            input.paymentToken,
          ],
        );
        const attemptRows: AttemptRow[] = await queryRunner.query(
          `INSERT INTO "payments"."payment_attempts" (
             "id", "payment_id", "kind", "attempt_number", "operation_key",
             "provider_idempotency_key", "amount_minor", "currency", "status",
             "actor_id", "channel", "correlation_id"
           ) VALUES ($1, $2, 'CHARGE', 1, $3, $4, $5, $6, 'PENDING', $7, $8, $9)
           RETURNING *`,
          [
            input.attemptId,
            input.paymentId,
            input.idempotencyKey,
            input.providerIdempotencyKey,
            input.amountMinor,
            input.currency,
            input.actorId,
            input.channel,
            input.correlationId,
          ],
        );
        return {
          payment: mapPayment(paymentRows[0]),
          attempt: mapAttempt(attemptRows[0]),
        };
      } catch (error) {
        throw translateUniqueViolation(error);
      }
    });
  }

  async resolveCharge(input: ResolveChargeInput): Promise<PaymentRecord> {
    return this.inTransaction(async (queryRunner) => {
      const lockedRows: Array<{ status: PaymentStatus }> =
        await queryRunner.query(
          `SELECT "status" FROM "payments"."payments" WHERE "id" = $1 FOR UPDATE`,
          [input.paymentId],
        );
      if (!lockedRows[0]) throw new PaymentStateConflictError();
      const previousStatus = lockedRows[0].status;

      await queryRunner.query(
        `UPDATE "payments"."payment_attempts"
            SET "status" = $2, "provider_reference" = $3, "error_code" = $4,
                "finished_at" = now()
          WHERE "id" = $1 AND "status" IN ('PENDING', 'UNKNOWN')`,
        [
          input.attemptId,
          input.attemptStatus,
          input.providerReference ?? null,
          input.errorCode ?? null,
        ],
      );
      await queryRunner.query(
        `UPDATE "payments"."payments"
            SET "status" = $2,
                "provider_payment_id" = COALESCE($3, "provider_payment_id"),
                "provider_reference" = COALESCE($4, "provider_reference"),
                "authorization_code" = COALESCE($5, "authorization_code"),
                "failure_code" = $6,
                "updated_at" = now()
          WHERE "id" = $1 AND "status" IN ('PENDING', 'UNKNOWN')`,
        [
          input.paymentId,
          input.paymentStatus,
          input.providerPaymentId ?? null,
          input.providerReference ?? null,
          input.authorizationCode ?? null,
          input.failureCode ?? null,
        ],
      );
      const payment = await this.requireById(queryRunner, input.paymentId);
      if (previousStatus !== 'APPROVED' && payment.status === 'APPROVED') {
        const attempts: Array<{ correlation_id: string }> = await queryRunner.query(
          `SELECT "correlation_id" FROM "payments"."payment_attempts" WHERE "id" = $1`,
          [input.attemptId],
        );
        await enqueueErpPayment(this.outbox, queryRunner.manager, {
          orderId: payment.orderId,
          userId: payment.customerId,
          paidAt: payment.updatedAt.toISOString(),
          correlationId: attempts[0]?.correlation_id ?? payment.id,
        });
      }
      if (
        payment.status !== previousStatus &&
        (payment.status === 'UNKNOWN' || payment.status === 'REJECTED')
      ) {
        await this.enqueuePaymentStatusNotification(
          queryRunner,
          payment,
          previousStatus as 'PENDING' | 'UNKNOWN',
          input.attemptId,
        );
      }
      if (payment.status === 'UNKNOWN') {
        await this.enqueueReconciliation(queryRunner, payment, input.attemptId);
      }
      return payment;
    });
  }

  /**
   * Un cobro con resultado desconocido queda inmovilizado en la cola de
   * contingencia: el worker lo concilia con PayKlik sin perder la venta. Se
   * encola en la misma transacción que lo marca UNKNOWN.
   */
  private async enqueueReconciliation(
    queryRunner: QueryRunner,
    payment: PaymentRecord,
    attemptId: string,
  ): Promise<void> {
    const attempts: Array<{ correlation_id: string }> = await queryRunner.query(
      `SELECT "correlation_id" FROM "payments"."payment_attempts" WHERE "id" = $1`,
      [attemptId],
    );
    const payload: PaymentReconciliationJobPayload = {
      paymentId: payment.id,
      orderId: payment.orderId,
    };
    await this.outbox.enqueue(queryRunner.manager, {
      jobType: PAYMENT_RECONCILIATION_JOB_TYPE,
      aggregateType: 'PAYMENT',
      aggregateId: payment.id,
      payloadVersion: 1,
      payload,
      deduplicationKey: paymentReconciliationDeduplicationKey(payment.id),
      correlationId: attempts[0]?.correlation_id,
    });
  }

  private async enqueuePaymentStatusNotification(
    queryRunner: QueryRunner,
    payment: PaymentRecord,
    previousStatus: 'PENDING' | 'UNKNOWN',
    attemptId: string,
  ): Promise<void> {
    const attempts: Array<{ correlation_id: string }> = await queryRunner.query(
      `SELECT "correlation_id" FROM "payments"."payment_attempts" WHERE "id" = $1`,
      [attemptId],
    );
    const payload: PaymentStatusNotificationPayload = {
      paymentId: payment.id,
      orderId: payment.orderId,
      userId: payment.customerId,
      previousStatus,
      newStatus: payment.status as 'UNKNOWN' | 'REJECTED',
    };
    await this.outbox.enqueue(queryRunner.manager, {
      jobType: PAYMENT_STATUS_NOTIFICATION_JOB_TYPE,
      aggregateType: 'PAYMENT',
      aggregateId: payment.id,
      payloadVersion: 1,
      payload,
      deduplicationKey: paymentStatusNotificationDeduplicationKey(
        payment.id,
        payload.newStatus,
      ),
      correlationId: attempts[0]?.correlation_id,
    });
  }

  async findLatestRefundAttempt(
    paymentId: string,
    operationKey: string,
  ): Promise<PaymentAttemptRecord | null> {
    const rows: AttemptRow[] = await this.dataSource.query(
      `SELECT * FROM "payments"."payment_attempts"
        WHERE "payment_id" = $1 AND "kind" = 'REFUND' AND "operation_key" = $2
        ORDER BY "attempt_number" DESC LIMIT 1`,
      [paymentId, operationKey],
    );
    return rows[0] ? mapAttempt(rows[0]) : null;
  }

  async startRefund(
    input: StartRefundInput,
  ): Promise<{ payment: PaymentRecord; attempt: PaymentAttemptRecord }> {
    return this.inTransaction(async (queryRunner) => {
      // El bloqueo de fila serializa reembolsos concurrentes del mismo cobro.
      const paymentRows: PaymentRow[] = await queryRunner.query(
        `SELECT * FROM "payments"."payments" WHERE "id" = $1 FOR UPDATE`,
        [input.paymentId],
      );
      if (!paymentRows[0]) throw new PaymentStateConflictError();
      const payment = mapPayment(paymentRows[0]);

      const latestRows: AttemptRow[] = await queryRunner.query(
        `SELECT * FROM "payments"."payment_attempts"
          WHERE "payment_id" = $1 AND "kind" = 'REFUND' AND "operation_key" = $2
          ORDER BY "attempt_number" DESC LIMIT 1`,
        [input.paymentId, input.operationKey],
      );
      const latest = latestRows[0];
      const isRetryOfUnknown =
        payment.status === 'REFUND_PENDING' && latest?.status === 'UNKNOWN';

      if (payment.status !== 'APPROVED' && !isRetryOfUnknown) {
        throw new PaymentStateConflictError();
      }
      if (
        input.amountMinor >
        payment.amountMinor - payment.refundedAmountMinor
      ) {
        throw new PaymentStateConflictError(
          'El reembolso excede el saldo disponible del cobro.',
        );
      }

      const attemptNumberRows: Array<{ next: number }> =
        await queryRunner.query(
          `SELECT COALESCE(MAX("attempt_number"), 0) + 1 AS "next"
           FROM "payments"."payment_attempts"
          WHERE "payment_id" = $1 AND "kind" = 'REFUND'`,
          [input.paymentId],
        );
      const attemptRows: AttemptRow[] = await queryRunner.query(
        `INSERT INTO "payments"."payment_attempts" (
           "id", "payment_id", "kind", "attempt_number", "operation_key",
           "provider_idempotency_key", "amount_minor", "currency", "status",
           "actor_id", "channel", "correlation_id"
         ) VALUES ($1, $2, 'REFUND', $3, $4, $5, $6, $7, 'PENDING', $8, $9, $10)
         RETURNING *`,
        [
          input.attemptId,
          input.paymentId,
          Number(attemptNumberRows[0].next),
          input.operationKey,
          input.providerIdempotencyKey,
          input.amountMinor,
          input.currency,
          input.actorId,
          input.channel,
          input.correlationId,
        ],
      );
      const updatedRows = returnedRows<PaymentRow>(
        await queryRunner.query(
          `UPDATE "payments"."payments"
              SET "status" = 'REFUND_PENDING', "updated_at" = now()
            WHERE "id" = $1 RETURNING *`,
          [input.paymentId],
        ),
      );

      return {
        payment: mapPayment(updatedRows[0]),
        attempt: mapAttempt(attemptRows[0]),
      };
    });
  }

  async resolveRefund(input: ResolveRefundInput): Promise<PaymentRecord> {
    return this.inTransaction(async (queryRunner) => {
      const attemptRows = returnedRows<AttemptRow>(
        await queryRunner.query(
          `UPDATE "payments"."payment_attempts"
              SET "status" = $2, "provider_reference" = $3, "error_code" = $4,
                  "finished_at" = now()
            WHERE "id" = $1 AND "status" IN ('PENDING', 'UNKNOWN')
            RETURNING *`,
          [
            input.attemptId,
            input.attemptStatus,
            input.providerReference ?? null,
            input.errorCode ?? null,
          ],
        ),
      );

      // Si el intento ya estaba resuelto, no se vuelve a aplicar al saldo.
      const attempt = attemptRows[0];
      if (attempt && input.attemptStatus === 'REFUNDED') {
        await queryRunner.query(
          `UPDATE "payments"."payments"
              SET "refunded_amount_minor" = "refunded_amount_minor" + $2,
                  "status" = CASE
                    WHEN "refunded_amount_minor" + $2 >= "amount_minor" THEN 'REFUNDED'
                    ELSE 'APPROVED' END,
                  "updated_at" = now()
            WHERE "id" = $1`,
          [input.paymentId, attempt.amount_minor],
        );
      } else if (attempt && input.attemptStatus === 'REJECTED') {
        await queryRunner.query(
          `UPDATE "payments"."payments"
              SET "status" = 'APPROVED', "updated_at" = now()
            WHERE "id" = $1 AND "status" = 'REFUND_PENDING'`,
          [input.paymentId],
        );
      }

      return this.requireById(queryRunner, input.paymentId);
    });
  }

  private async requireById(
    queryRunner: QueryRunner,
    paymentId: string,
  ): Promise<PaymentRecord> {
    const rows: PaymentRow[] = await queryRunner.query(
      `SELECT * FROM "payments"."payments" WHERE "id" = $1`,
      [paymentId],
    );
    if (!rows[0]) throw new PaymentStateConflictError();
    return mapPayment(rows[0]);
  }

  private async inTransaction<T>(
    work: (queryRunner: QueryRunner) => Promise<T>,
  ): Promise<T> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();
    try {
      const result = await work(queryRunner);
      await queryRunner.commitTransaction();
      return result;
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }
}

/**
 * El driver PostgreSQL de TypeORM devuelve UPDATE/DELETE como [filas, rowCount],
 * mientras SELECT/INSERT devuelven directamente las filas.
 */
function returnedRows<Row>(result: unknown): Row[] {
  if (!Array.isArray(result)) {
    throw new Error('Se esperaban filas de PostgreSQL desde TypeORM.');
  }
  const [rows, rowCount] = result;
  if (
    result.length === 2 &&
    Array.isArray(rows) &&
    typeof rowCount === 'number'
  ) {
    return rows as Row[];
  }
  return result as Row[];
}

function translateUniqueViolation(error: unknown): unknown {
  const details = error as {
    code?: string;
    constraint?: string;
    driverError?: { constraint?: string };
  };
  if (details?.code !== '23505') return error;

  const constraint = details.constraint ?? details.driverError?.constraint;
  if (constraint === 'uq_payments_idempotency_key') {
    return new PaymentIdempotencyConflictError();
  }
  if (constraint === 'uq_payments_order_active') {
    return new ActivePaymentExistsError();
  }
  return error;
}

function mapPayment(row: PaymentRow): PaymentRecord {
  return {
    id: row.id,
    orderId: row.order_id,
    customerId: row.customer_id,
    channel: row.channel,
    method: row.method,
    amountMinor: Number(row.amount_minor),
    currency: row.currency,
    status: row.status,
    idempotencyKey: row.idempotency_key,
    requestFingerprint: row.request_fingerprint,
    paymentToken: row.payment_token,
    providerPaymentId: row.provider_payment_id,
    providerReference: row.provider_reference,
    authorizationCode: row.authorization_code,
    failureCode: row.failure_code,
    refundedAmountMinor: Number(row.refunded_amount_minor),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapAttempt(row: AttemptRow): PaymentAttemptRecord {
  return {
    id: row.id,
    paymentId: row.payment_id,
    kind: row.kind,
    attemptNumber: Number(row.attempt_number),
    operationKey: row.operation_key,
    providerIdempotencyKey: row.provider_idempotency_key,
    amountMinor: Number(row.amount_minor),
    currency: row.currency,
    status: row.status,
    providerReference: row.provider_reference,
    errorCode: row.error_code,
    actorId: row.actor_id,
    channel: row.channel,
    correlationId: row.correlation_id,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
  };
}
