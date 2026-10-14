import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource, type EntityManager, type QueryRunner } from 'typeorm';
import {
  CREDIT_APPLICATION_DECIDED_EVENT_V1,
  INVOICE_GENERATION_JOB_TYPE,
  type CreditApplicationDecidedEventV1,
  type CreditApplicationStatus,
  type CreditPublicReasonCode,
  type InvoiceGenerationJobPayload,
} from '@sgo/contracts';
import { OutboxService, extractReturnedRows } from '@sgo/outbox';
import type { CreditRuleCheck } from '../domain/credit-policy.js';
import {
  CREDIT_EVALUATION_JOB_TYPE,
  type CreditEvaluationJobPayload,
} from '../application/credit.tokens.js';

export interface CreditApplicationRecord {
  id: string;
  orderId: string;
  customerId: string;
  amountMinor: number;
  currency: string;
  status: CreditApplicationStatus;
  idempotencyKey: string;
  requestFingerprint: string;
  correlationId: string;
  policyVersion: string | null;
  publicReasonCodes: CreditPublicReasonCode[];
  createdAt: Date;
  decidedAt: Date | null;
  dueAt: Date | null;
  /**
   * Clave del cliente en el ERP: identity.customers.id si tiene perfil, si no
   * users.id (como en las ventas y pagos al ERP). Solo la carga findById.
   */
  erpCustomerId?: string;
}

export interface NewCreditApplicationInput {
  applicationId: string;
  orderId: string;
  customerId: string;
  amountMinor: number;
  currency: string;
  idempotencyKey: string;
  requestFingerprint: string;
  correlationId: string;
}

export interface DecideCreditApplicationInput {
  applicationId: string;
  decision: Extract<CreditApplicationStatus, 'APPROVED' | 'REJECTED'>;
  policyVersion: string;
  publicReasonCodes: readonly CreditPublicReasonCode[];
  checks: readonly CreditRuleCheck[];
  decidedAt: Date;
  /** Solo para aprobadas: vencimiento a 30 días desde la decisión. */
  dueAt: Date | null;
  correlationId: string;
}

export interface OrderAwaitingCreditApplication {
  orderId: string;
  customerId: string;
  amountMinor: number;
  currency: string;
}

interface ApplicationRow {
  id: string;
  order_id: string;
  customer_id: string;
  amount_minor: string;
  currency: string;
  status: CreditApplicationStatus;
  idempotency_key: string;
  request_fingerprint: string;
  correlation_id: string;
  policy_version: string | null;
  public_reason_codes: CreditPublicReasonCode[];
  created_at: Date;
  decided_at: Date | null;
  due_at: Date | null;
  erp_customer_id?: string;
}

/**
 * Persistencia del módulo de crédito. Cada operación que cambia estado y
 * debe avisar a otros módulos lo hace en una sola transacción breve, y
 * ninguna llamada externa ocurre dentro de ella.
 */
@Injectable()
export class CreditStore {
  constructor(
    private readonly dataSource: DataSource,
    private readonly outbox: OutboxService,
  ) {}

  async findById(applicationId: string): Promise<CreditApplicationRecord | null> {
    const rows: ApplicationRow[] = await this.dataSource.query(
      `SELECT a.*, coalesce(c."id", a."customer_id")::text AS "erp_customer_id"
         FROM "credit"."credit_applications" a
         LEFT JOIN "identity"."customers" c ON c."user_id" = a."customer_id"
        WHERE a."id" = $1`,
      [applicationId],
    );
    return rows[0] ? mapApplication(rows[0]) : null;
  }

  async findByOrderId(orderId: string): Promise<CreditApplicationRecord | null> {
    const rows: ApplicationRow[] = await this.dataSource.query(
      `SELECT * FROM "credit"."credit_applications" WHERE "order_id" = $1`,
      [orderId],
    );
    return rows[0] ? mapApplication(rows[0]) : null;
  }

  /** Busca por llave de idempotencia y, si no hay, por orden. */
  async findExisting(
    idempotencyKey: string,
    orderId: string,
  ): Promise<CreditApplicationRecord | null> {
    const rows: ApplicationRow[] = await this.dataSource.query(
      `SELECT * FROM "credit"."credit_applications"
        WHERE "idempotency_key" = $1 OR "order_id" = $2
        ORDER BY ("idempotency_key" = $1) DESC
        LIMIT 1`,
      [idempotencyKey, orderId],
    );
    return rows[0] ? mapApplication(rows[0]) : null;
  }

  /**
   * Crea la solicitud pendiente y encola su evaluación en la misma
   * transacción. Si la orden o la llave ya tienen solicitud no inserta nada
   * y devuelve `created: false`, de modo que repetir la operación es seguro.
   */
  async createWithEvaluationJob(
    input: NewCreditApplicationInput,
  ): Promise<{ application: CreditApplicationRecord | null; created: boolean }> {
    return this.inTransaction(async (queryRunner) => {
      const inserted = extractReturnedRows<ApplicationRow>(
        await queryRunner.query(
          `INSERT INTO "credit"."credit_applications" (
             "id", "order_id", "customer_id", "amount_minor", "currency",
             "idempotency_key", "request_fingerprint", "correlation_id"
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT DO NOTHING
           RETURNING *`,
          [
            input.applicationId,
            input.orderId,
            input.customerId,
            input.amountMinor,
            input.currency,
            input.idempotencyKey,
            input.requestFingerprint,
            input.correlationId,
          ],
        ),
      );
      const row = inserted[0];
      if (!row) return { application: null, created: false };

      const payload: CreditEvaluationJobPayload = {
        applicationId: input.applicationId,
        orderId: input.orderId,
      };
      await this.outbox.enqueue(queryRunner.manager, {
        jobType: CREDIT_EVALUATION_JOB_TYPE,
        aggregateType: 'CREDIT_APPLICATION',
        aggregateId: input.applicationId,
        payloadVersion: 1,
        payload,
        deduplicationKey: `credit-evaluation:${input.applicationId}`,
        correlationId: input.correlationId,
      });

      return { application: mapApplication(row), created: true };
    });
  }

  /**
   * Registra la decisión de forma atómica: solicitud, obligación, resultado
   * sobre la orden y evento. Devuelve `null` si otro proceso ya la decidió,
   * por lo que repetir el mismo trabajo no duplica ningún efecto.
   */
  async decide(
    input: DecideCreditApplicationInput,
  ): Promise<CreditApplicationRecord | null> {
    return this.inTransaction(async (queryRunner) => {
      const updated = extractReturnedRows<ApplicationRow>(
        await queryRunner.query(
          `UPDATE "credit"."credit_applications"
              SET "status" = $2, "policy_version" = $3,
                  "public_reason_codes" = $4::jsonb,
                  "decision_checks" = $5::jsonb,
                  "decided_at" = $6, "due_at" = $7
            WHERE "id" = $1 AND "status" = 'PENDING_EVALUATION'
            RETURNING *`,
          [
            input.applicationId,
            input.decision,
            input.policyVersion,
            JSON.stringify(input.publicReasonCodes),
            JSON.stringify(input.checks),
            input.decidedAt,
            input.dueAt,
          ],
        ),
      );
      const row = updated[0];
      if (!row) return null;
      const application = mapApplication(row);

      if (input.decision === 'APPROVED' && input.dueAt) {
        await queryRunner.query(
          `INSERT INTO "credit"."credit_obligations"
             ("application_id", "order_id", "customer_id", "amount_minor",
              "currency", "due_at")
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT DO NOTHING`,
          [
            application.id,
            application.orderId,
            application.customerId,
            application.amountMinor,
            application.currency,
            input.dueAt,
          ],
        );
      }

      await this.applyOrderOutcome(
        queryRunner,
        application,
        input.decision,
        input.correlationId,
      );

      const event: CreditApplicationDecidedEventV1 = {
        eventType: CREDIT_APPLICATION_DECIDED_EVENT_V1,
        applicationId: application.id,
        orderId: application.orderId,
        decision: input.decision,
        policyVersion: input.policyVersion,
        publicReasonCodes: input.publicReasonCodes,
        correlationId: input.correlationId,
        occurredAt: input.decidedAt.toISOString(),
      };
      await this.outbox.enqueue(queryRunner.manager, {
        jobType: CREDIT_APPLICATION_DECIDED_EVENT_V1,
        aggregateType: 'CREDIT_APPLICATION',
        aggregateId: application.id,
        payloadVersion: 1,
        payload: event as unknown as Record<string, unknown>,
        deduplicationKey: `credit-decision:${application.id}`,
        correlationId: input.correlationId,
      });

      return application;
    });
  }

  /**
   * Pedidos que quedaron en CREDIT_PENDING sin solicitud (por ejemplo, la
   * API cayó entre confirmar el pedido y registrar el crédito).
   */
  async findOrdersAwaitingApplication(
    olderThanSeconds: number,
    limit: number,
  ): Promise<OrderAwaitingCreditApplication[]> {
    const rows: Array<{
      id: string;
      customer_id: string;
      amount_minor: string;
      total_currency: string;
    }> = await this.dataSource.query(
      `SELECT o."id", o."customer_id",
              round(o."total_amount" * 100)::bigint AS "amount_minor",
              o."total_currency"
         FROM "orders"."orders" o
        WHERE o."status" = 'CREDIT_PENDING'
          AND o."updated_at" < now() - make_interval(secs => $1)
          AND NOT EXISTS (
            SELECT 1 FROM "credit"."credit_applications" a
             WHERE a."order_id" = o."id")
        ORDER BY o."updated_at" ASC
        LIMIT $2`,
      [olderThanSeconds, limit],
    );
    return rows.map((row) => ({
      orderId: row.id,
      customerId: row.customer_id,
      amountMinor: Number(row.amount_minor),
      currency: row.total_currency,
    }));
  }

  /**
   * Efecto de la decisión sobre la orden, en la misma transacción:
   * aprobada pasa a PENDING_FISCAL y entra al circuito de facturación (el
   * mismo que un pago aprobado); rechazada vuelve a PENDING_PAYMENT para que
   * el cliente pueda pagar con PayKlik. Solo actúa si la orden sigue en
   * CREDIT_PENDING, así que un reintento no repite nada.
   *
   * No encola aviso de cambio de estado de la orden: el cliente recibe el
   * evento `credit.application.decided.v1`, y avisar por ambos lados lo
   * notificaría dos veces.
   */
  private async applyOrderOutcome(
    queryRunner: QueryRunner,
    application: CreditApplicationRecord,
    decision: 'APPROVED' | 'REJECTED',
    correlationId: string,
  ): Promise<void> {
    const target = decision === 'APPROVED' ? 'PENDING_FISCAL' : 'PENDING_PAYMENT';
    const reason =
      decision === 'APPROVED'
        ? 'Crédito aprobado; retenida para emisión y certificación fiscal electrónica'
        : 'Crédito no aprobado; el cliente puede pagar con otro medio';

    const orders = extractReturnedRows<{
      id: string;
      order_number: string;
      customer_id: string;
      total_amount: string;
      total_currency: string;
    }>(
      await queryRunner.query(
        `UPDATE "orders"."orders"
            SET "status" = $2, "updated_at" = now()
          WHERE "id" = $1 AND "status" = 'CREDIT_PENDING'
          RETURNING "id", "order_number", "customer_id", "total_amount",
                    "total_currency"`,
        [application.orderId, target],
      ),
    );
    const order = orders[0];
    if (!order) return;

    await queryRunner.query(
      `INSERT INTO "orders"."order_status_history" (
         "id", "order_id", "previous_status", "new_status", "actor_id",
         "actor_role", "reason", "correlation_id"
       ) VALUES ($1, $2, 'CREDIT_PENDING', $3, 'SYSTEM', 'SYSTEM', $4, $5)`,
      [randomUUID(), order.id, target, reason, correlationId],
    );

    if (decision === 'REJECTED') return;
    await this.enqueueInvoice(queryRunner.manager, order, correlationId);
  }

  /** Crea la factura PENDING y encola su certificación, como el pago aprobado. */
  private async enqueueInvoice(
    manager: EntityManager,
    order: {
      id: string;
      order_number: string;
      customer_id: string;
      total_amount: string;
      total_currency: string;
    },
    correlationId: string,
  ): Promise<void> {
    const invoiceId = randomUUID();
    const idempotencyKey = `inv-${order.order_number}-credit`;
    const taxId = 'CF';
    const customerName = 'CONSUMIDOR FINAL';

    const invoices = extractReturnedRows<{ id: string }>(
      await manager.query(
        `INSERT INTO "billing"."invoices" (
           "id", "order_id", "customer_id", "tax_id", "customer_name",
           "idempotency_key", "status", "total_amount", "currency"
         ) VALUES ($1, $2, $3, $4, $5, $6, 'PENDING', $7, $8)
         ON CONFLICT ("order_id") DO UPDATE SET "updated_at" = now()
         RETURNING "id"`,
        [
          invoiceId,
          order.id,
          order.customer_id,
          taxId,
          customerName,
          idempotencyKey,
          order.total_amount,
          order.total_currency,
        ],
      ),
    );
    const effectiveInvoiceId = invoices[0]?.id ?? invoiceId;

    const payload: InvoiceGenerationJobPayload = {
      invoiceId: effectiveInvoiceId,
      orderId: order.id,
      customerId: order.customer_id,
      taxId,
      customerName,
      totalAmount: order.total_amount,
      currency: order.total_currency,
      idempotencyKey,
    };
    await this.outbox.enqueue(manager, {
      jobType: INVOICE_GENERATION_JOB_TYPE,
      aggregateType: 'INVOICE',
      aggregateId: effectiveInvoiceId,
      payloadVersion: 1,
      payload: { ...payload },
      deduplicationKey: `invoice-gen:${effectiveInvoiceId}`,
      correlationId,
    });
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

function mapApplication(row: ApplicationRow): CreditApplicationRecord {
  return {
    id: row.id,
    orderId: row.order_id,
    customerId: row.customer_id,
    amountMinor: Number(row.amount_minor),
    currency: row.currency,
    status: row.status,
    idempotencyKey: row.idempotency_key,
    requestFingerprint: row.request_fingerprint,
    correlationId: row.correlation_id,
    policyVersion: row.policy_version,
    publicReasonCodes: row.public_reason_codes ?? [],
    createdAt: row.created_at,
    decidedAt: row.decided_at,
    dueAt: row.due_at,
    ...(row.erp_customer_id ? { erpCustomerId: row.erp_customer_id } : {}),
  };
}
