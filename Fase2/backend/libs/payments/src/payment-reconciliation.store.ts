import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  ORDER_STATUS_NOTIFICATION_JOB_TYPE,
  PAYMENT_RECONCILIATION_JOB_TYPE,
  PAYMENT_STATUS_NOTIFICATION_JOB_TYPE,
  paymentReconciliationDeduplicationKey,
  paymentStatusNotificationDeduplicationKey,
  INVOICE_GENERATION_JOB_TYPE,
  type OrderStatusNotificationPayload,
  type PaymentReconciliationEntryDto,
  type PaymentReconciliationItemDto,
  type PaymentReconciliationJobPayload,
  type PaymentStatusNotificationPayload,
  type PaymentReconciliationOutcome,
  type PaymentReconciliationSummaryDto,
  type PaymentReconciliationTrigger,
  type PaymentStatus,
  type InvoiceGenerationJobPayload,
} from '@sgo/contracts';
import { OutboxService, extractReturnedRows } from '@sgo/outbox';
import { randomUUID } from 'node:crypto';
import { enqueueErpPayment } from './erp-payment-outbox.js';

/** Cobro tal como lo necesita la conciliación; incluye el alias ficticio de la tarjeta. */
export interface ReconcilablePayment {
  id: string;
  orderId: string;
  status: PaymentStatus;
  amountMinor: number;
  currency: string;
  paymentToken: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ChargeResolution {
  paymentStatus: Extract<PaymentStatus, 'APPROVED' | 'REJECTED' | 'UNKNOWN'>;
  outcome: Extract<
    PaymentReconciliationOutcome,
    'APPROVED' | 'REJECTED' | 'STILL_UNKNOWN' | 'NEEDS_REVIEW'
  >;
  providerPaymentId?: string | null;
  providerReference?: string | null;
  authorizationCode?: string | null;
  failureCode?: string | null;
  errorCode?: string | null;
}

export interface ApplyResolutionInput {
  paymentId: string;
  resolution: ChargeResolution;
  trigger: PaymentReconciliationTrigger;
  actorId: string | null;
  correlationId: string;
}

export interface UnresolvedPaymentRef {
  paymentId: string;
  orderId: string;
}

interface PaymentRow {
  id: string;
  order_id: string;
  status: PaymentStatus;
  amount_minor: string;
  currency: string;
  payment_token: string | null;
  created_at: Date;
  updated_at: Date;
}

interface ItemRow {
  payment_id: string;
  order_id: string;
  order_number: string;
  status: PaymentStatus;
  amount_minor: string;
  currency: string;
  channel: string;
  created_at: Date;
  updated_at: Date;
  age_seconds: string;
  last_error_code: string | null;
  job_id: string | null;
  job_status: string | null;
  job_attempt_count: number | null;
  job_last_error: string | null;
}

interface EntryRow {
  id: string;
  payment_id: string;
  order_id: string;
  order_number: string;
  trigger: PaymentReconciliationTrigger;
  outcome: PaymentReconciliationOutcome;
  previous_status: PaymentStatus;
  new_status: PaymentStatus;
  error_code: string | null;
  created_at: Date;
}

const UNRESOLVED_WHERE = `(p."status" = 'UNKNOWN'
       OR (p."status" = 'PENDING'
           AND p."updated_at" < now() - make_interval(secs => $1)))`;

/**
 * Persistencia de la conciliación de cobros. Aplica el resultado del cobro, el
 * paso de la orden a PAGADA y la bitácora en una sola transacción, de modo que
 * repetir la conciliación nunca duplica efectos.
 */
@Injectable()
export class PaymentReconciliationStore {
  constructor(
    private readonly dataSource: DataSource,
    private readonly outbox: OutboxService,
  ) {}

  async findForReconciliation(
    paymentId: string,
  ): Promise<ReconcilablePayment | null> {
    const rows: PaymentRow[] = await this.dataSource.query(
      `SELECT "id", "order_id", "status", "amount_minor", "currency",
              "payment_token", "created_at", "updated_at"
         FROM "payments"."payments" WHERE "id" = $1`,
      [paymentId],
    );
    const row = rows[0];
    if (!row) return null;
    return {
      id: row.id,
      orderId: row.order_id,
      status: row.status,
      amountMinor: Number(row.amount_minor),
      currency: row.currency,
      paymentToken: row.payment_token,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  /**
   * Aplica el resultado si el cobro sigue sin resolverse. Devuelve `null` cuando
   * otro proceso ya lo resolvió, y el estado final en caso contrario.
   */
  async applyResolution(
    input: ApplyResolutionInput,
  ): Promise<{ status: PaymentStatus; previousStatus: PaymentStatus } | null> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();
    try {
      const locked: Array<{
        status: PaymentStatus;
        order_id: string;
        customer_id: string;
      }> =
        await queryRunner.query(
          `SELECT "status", "order_id", "customer_id" FROM "payments"."payments"
            WHERE "id" = $1 FOR UPDATE`,
          [input.paymentId],
        );
      const current = locked[0];
      if (!current || !['PENDING', 'UNKNOWN'].includes(current.status)) {
        await queryRunner.rollbackTransaction();
        return null;
      }

      const { resolution } = input;
      const attemptStatus = resolution.paymentStatus;
      await queryRunner.query(
        `UPDATE "payments"."payment_attempts"
            SET "status" = $2, "provider_reference" = $3, "error_code" = $4,
                "finished_at" = CASE WHEN $5::boolean THEN now() ELSE NULL END
          WHERE "id" = (
            SELECT "id" FROM "payments"."payment_attempts"
             WHERE "payment_id" = $1 AND "kind" = 'CHARGE'
             ORDER BY "attempt_number" DESC LIMIT 1)
            AND "status" IN ('PENDING', 'UNKNOWN')`,
        [
          input.paymentId,
          attemptStatus,
          resolution.providerReference ?? null,
          resolution.errorCode ?? null,
          resolution.paymentStatus !== 'UNKNOWN',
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
          WHERE "id" = $1`,
        [
          input.paymentId,
          resolution.paymentStatus,
          resolution.providerPaymentId ?? null,
          resolution.providerReference ?? null,
          resolution.authorizationCode ?? null,
          resolution.failureCode ?? null,
        ],
      );

      if (resolution.paymentStatus === 'APPROVED') {
        await this.markOrderPaid(
          queryRunner,
          current.order_id,
          input.correlationId,
        );
        const updated: Array<{ updated_at: Date }> = await queryRunner.query(
          `SELECT "updated_at" FROM "payments"."payments" WHERE "id" = $1`,
          [input.paymentId],
        );
        await enqueueErpPayment(this.outbox, queryRunner.manager, {
          orderId: current.order_id,
          userId: current.customer_id,
          paidAt: updated[0].updated_at.toISOString(),
          correlationId: input.correlationId,
        });
      }

      if (
        current.status !== resolution.paymentStatus &&
        (resolution.paymentStatus === 'UNKNOWN' ||
          resolution.paymentStatus === 'REJECTED')
      ) {
        const payload: PaymentStatusNotificationPayload = {
          paymentId: input.paymentId,
          orderId: current.order_id,
          userId: current.customer_id,
          previousStatus: current.status as 'PENDING' | 'UNKNOWN',
          newStatus: resolution.paymentStatus,
        };
        await this.outbox.enqueue(queryRunner.manager, {
          jobType: PAYMENT_STATUS_NOTIFICATION_JOB_TYPE,
          aggregateType: 'PAYMENT',
          aggregateId: input.paymentId,
          payloadVersion: 1,
          payload,
          deduplicationKey: paymentStatusNotificationDeduplicationKey(
            input.paymentId,
            payload.newStatus,
          ),
          correlationId: input.correlationId,
        });
      }

      await queryRunner.query(
        `INSERT INTO "payments"."payment_reconciliations" (
           "payment_id", "trigger", "outcome", "previous_status", "new_status",
           "error_code", "actor_id", "correlation_id"
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          input.paymentId,
          input.trigger,
          resolution.outcome,
          current.status,
          resolution.paymentStatus,
          resolution.errorCode ?? null,
          input.actorId,
          input.correlationId,
        ],
      );

      await queryRunner.commitTransaction();
      return {
        status: resolution.paymentStatus,
        previousStatus: current.status,
      };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  /** Encola (de forma idempotente) el trabajo de conciliación de un cobro. */
  async ensureReconciliationJob(
    payment: UnresolvedPaymentRef,
    correlationId: string,
  ): Promise<void> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();
    try {
      const payload: PaymentReconciliationJobPayload = {
        paymentId: payment.paymentId,
        orderId: payment.orderId,
      };
      await this.outbox.enqueue(queryRunner.manager, {
        jobType: PAYMENT_RECONCILIATION_JOB_TYPE,
        aggregateType: 'PAYMENT',
        aggregateId: payment.paymentId,
        payloadVersion: 1,
        payload,
        deduplicationKey: paymentReconciliationDeduplicationKey(
          payment.paymentId,
        ),
        correlationId,
      });
      await queryRunner.commitTransaction();
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  /** Cobros sin resultado definitivo que aún no tienen trabajo de conciliación. */
  async findUnresolvedWithoutJob(
    staleAfterSeconds: number,
    limit: number,
  ): Promise<UnresolvedPaymentRef[]> {
    const rows: Array<{ id: string; order_id: string }> =
      await this.dataSource.query(
        `SELECT p."id", p."order_id"
           FROM "payments"."payments" p
          WHERE ${UNRESOLVED_WHERE}
            AND NOT EXISTS (
              SELECT 1 FROM "integration"."outbox_jobs" j
               WHERE j."job_type" = $2
                 AND j."deduplication_key" = 'payment-reconciliation:' || p."id"::text)
          ORDER BY p."updated_at" ASC
          LIMIT $3`,
        [staleAfterSeconds, PAYMENT_RECONCILIATION_JOB_TYPE, limit],
      );
    return rows.map((row) => ({ paymentId: row.id, orderId: row.order_id }));
  }

  async listUnresolved(
    staleAfterSeconds: number,
    limit: number,
  ): Promise<PaymentReconciliationItemDto[]> {
    const rows: ItemRow[] = await this.dataSource.query(
      `SELECT p."id" AS "payment_id", p."order_id", o."order_number",
              p."status", p."amount_minor", p."currency", p."channel",
              p."created_at", p."updated_at",
              EXTRACT(EPOCH FROM (now() - p."updated_at"))::bigint AS "age_seconds",
              (SELECT a."error_code" FROM "payments"."payment_attempts" a
                WHERE a."payment_id" = p."id" AND a."kind" = 'CHARGE'
                ORDER BY a."attempt_number" DESC LIMIT 1) AS "last_error_code",
              j."id" AS "job_id", j."status" AS "job_status",
              j."attempt_count" AS "job_attempt_count",
              j."last_error_sanitized" AS "job_last_error"
         FROM "payments"."payments" p
         JOIN "orders"."orders" o ON o."id" = p."order_id"
         LEFT JOIN LATERAL (
           SELECT x."id", x."status", x."attempt_count", x."last_error_sanitized"
             FROM "integration"."outbox_jobs" x
            WHERE x."job_type" = $2 AND x."aggregate_type" = 'PAYMENT'
              AND x."aggregate_id" = p."id"::text
            ORDER BY x."created_at" DESC LIMIT 1) j ON true
        WHERE ${UNRESOLVED_WHERE}
        ORDER BY p."updated_at" ASC
        LIMIT $3`,
      [staleAfterSeconds, PAYMENT_RECONCILIATION_JOB_TYPE, limit],
    );
    return rows.map(mapItem);
  }

  async summarize(
    staleAfterSeconds: number,
  ): Promise<PaymentReconciliationSummaryDto> {
    const rows: Array<{
      unknown_count: string;
      pending_stale: string;
      needs_attention: string;
      resolved_24h: string;
      oldest_seconds: string | null;
    }> = await this.dataSource.query(
      `SELECT
         (SELECT count(*) FROM "payments"."payments" WHERE "status" = 'UNKNOWN') AS "unknown_count",
         (SELECT count(*) FROM "payments"."payments" p
           WHERE p."status" = 'PENDING'
             AND p."updated_at" < now() - make_interval(secs => $1)) AS "pending_stale",
         (SELECT count(*) FROM "payments"."payments" p
            JOIN "integration"."outbox_jobs" j
              ON j."job_type" = $2 AND j."aggregate_type" = 'PAYMENT'
             AND j."aggregate_id" = p."id"::text
           WHERE p."status" IN ('UNKNOWN', 'PENDING')
             AND j."status" = 'DEAD_LETTER') AS "needs_attention",
         (SELECT count(*) FROM "payments"."payment_reconciliations"
           WHERE "outcome" IN ('APPROVED', 'REJECTED')
             AND "created_at" > now() - interval '24 hours') AS "resolved_24h",
         (SELECT EXTRACT(EPOCH FROM (now() - min(p."updated_at")))::bigint
            FROM "payments"."payments" p
           WHERE ${UNRESOLVED_WHERE}) AS "oldest_seconds"`,
      [staleAfterSeconds, PAYMENT_RECONCILIATION_JOB_TYPE],
    );
    const row = rows[0];
    return {
      unknown: Number(row.unknown_count),
      pendingStale: Number(row.pending_stale),
      needsAttention: Number(row.needs_attention),
      resolvedLast24h: Number(row.resolved_24h),
      oldestUnresolvedSeconds:
        row.oldest_seconds === null ? null : Number(row.oldest_seconds),
    };
  }

  async listHistory(limit: number): Promise<PaymentReconciliationEntryDto[]> {
    const rows: EntryRow[] = await this.dataSource.query(
      `SELECT r."id", r."payment_id", p."order_id", o."order_number", r."trigger",
              r."outcome", r."previous_status", r."new_status", r."error_code",
              r."created_at"
         FROM "payments"."payment_reconciliations" r
         JOIN "payments"."payments" p ON p."id" = r."payment_id"
         JOIN "orders"."orders" o ON o."id" = p."order_id"
        ORDER BY r."created_at" DESC
        LIMIT $1`,
      [limit],
    );
    return rows.map((row) => ({
      id: row.id,
      paymentId: row.payment_id,
      orderId: row.order_id,
      orderNumber: row.order_number,
      trigger: row.trigger,
      outcome: row.outcome,
      previousStatus: row.previous_status,
      newStatus: row.new_status,
      errorCode: row.error_code,
      createdAt: row.created_at.toISOString(),
    }));
  }

  /** Pasa la orden a PAGADA solo si sigue pendiente; encola el aviso al cliente. */
  /** Pasa la orden a PENDING_FISCAL, registra la factura PENDING y encola el job de facturación */
  private async markOrderPaid(
    queryRunner: ReturnType<DataSource['createQueryRunner']>,
    orderId: string,
    correlationId: string,
  ): Promise<void> {
    const updated = extractReturnedRows<{
      id: string;
      order_number: string;
      customer_id: string;
      total_amount: string;
      total_currency: string;
    }>(
      await queryRunner.query(
        `UPDATE "orders"."orders"
            SET "status" = 'PENDING_FISCAL', "updated_at" = now()
          WHERE "id" = $1 AND "status" = 'PENDING_PAYMENT'
          RETURNING "id", "order_number", "customer_id", "total_amount", "total_currency"`,
        [orderId],
      ),
    );
    const order = updated[0];
    if (!order) return;

    const statusHistoryId = randomUUID();
    await queryRunner.query(
      `INSERT INTO "orders"."order_status_history" (
        "id", "order_id", "previous_status", "new_status", "actor_id",
        "actor_role", "reason", "correlation_id"
      ) VALUES ($1, $2, 'PENDING_PAYMENT', 'PENDING_FISCAL', 'SYSTEM', 'SYSTEM', $3, $4)`,
      [
        statusHistoryId,
        orderId,
        'Pago aprobado; retenida para emisión y certificación fiscal electrónica',
        correlationId,
      ],
    );

    // 1. Crear el registro inicial en billing.invoices en estado PENDING
    const invoiceId = randomUUID();
    const idempotencyKey = `inv-${order.order_number}-${Date.now()}`;
    const defaultTaxId = 'CF';
    const defaultCustomerName = 'CONSUMIDOR FINAL';

    await queryRunner.query(
      `INSERT INTO "billing"."invoices" (
        "id", "order_id", "customer_id", "tax_id", "customer_name",
        "idempotency_key", "status", "total_amount", "currency"
      ) VALUES ($1, $2, $3, $4, $5, $6, 'PENDING', $7, $8)
      ON CONFLICT ("order_id") DO NOTHING`,
      [
        invoiceId,
        order.id,
        order.customer_id,
        defaultTaxId,
        defaultCustomerName,
        idempotencyKey,
        order.total_amount,
        order.total_currency,
      ],
    );

    // 2. Encolar evento Outbox para que el worker procese la factura con SAT
    const invoicePayload: InvoiceGenerationJobPayload = {
      invoiceId,
      orderId: order.id,
      customerId: order.customer_id,
      taxId: defaultTaxId,
      customerName: defaultCustomerName,
      totalAmount: order.total_amount,
      currency: order.total_currency,
      idempotencyKey,
    };

    await this.outbox.enqueue(queryRunner.manager, {
      jobType: INVOICE_GENERATION_JOB_TYPE,
      aggregateType: 'INVOICE',
      aggregateId: invoiceId,
      payloadVersion: 1,
      payload: { ...invoicePayload },
      deduplicationKey: `invoice-gen:${invoiceId}`,
      correlationId,
    });

    // 3. Notificacion de cambio de estado de la orden (PENDING_PAYMENT -> PENDING_FISCAL)
    const payload: OrderStatusNotificationPayload = {
      statusHistoryId,
      orderId,
      userId: order.customer_id,
      orderNumber: order.order_number,
      previousStatus: 'PENDING_PAYMENT',
      newStatus: 'PENDING_FISCAL',
    };

    await this.outbox.enqueue(queryRunner.manager, {
      jobType: ORDER_STATUS_NOTIFICATION_JOB_TYPE,
      aggregateType: 'ORDER',
      aggregateId: orderId,
      payloadVersion: 1,
      payload,
      deduplicationKey: `order-status-history:${statusHistoryId}`,
      correlationId,
    });
  }
}

function mapItem(row: ItemRow): PaymentReconciliationItemDto {
  const amountMinor = Number(row.amount_minor);
  return {
    paymentId: row.payment_id,
    orderId: row.order_id,
    orderNumber: row.order_number,
    status: row.status,
    amount: { amountMinor, currency: row.currency },
    amountFormatted: `${row.currency} ${(amountMinor / 100).toFixed(2)}`,
    channel: row.channel,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    ageSeconds: Number(row.age_seconds),
    lastErrorCode: row.last_error_code,
    job: row.job_id
      ? {
          id: row.job_id,
          status: row.job_status as string,
          attemptCount: Number(row.job_attempt_count ?? 0),
          lastErrorCode: row.job_last_error,
        }
      : null,
    needsAttention: row.job_status === 'DEAD_LETTER',
  };
}
