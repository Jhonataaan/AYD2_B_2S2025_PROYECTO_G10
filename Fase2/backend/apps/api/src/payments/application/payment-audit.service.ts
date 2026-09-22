import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { PageResult } from '@sgo/platform';
import type {
  ChannelName,
  Money,
  PaymentAttemptKind,
  PaymentAuditEntryDto,
  PaymentAuditResult,
} from '@sgo/contracts';

/** Igual límite que el panel Outbox: acota el desplazamiento por eficiencia. */
const MAX_QUERY_OFFSET = 100_000;

export interface PaymentAuditFilters {
  orderId?: string;
  orderNumber?: string;
  channel?: ChannelName;
  kind?: PaymentAttemptKind;
  result?: PaymentAuditResult;
  createdFrom?: string;
  createdBefore?: string;
}

export interface PaymentAuditQueryOptions extends PaymentAuditFilters {
  page: number;
  pageSize: number;
}

export interface PaymentAuditPage extends PageResult<PaymentAuditEntryDto> {
  pageLimitReached: boolean;
}

interface AuditRow {
  attempt_id: string;
  payment_id: string;
  order_id: string;
  order_number: string;
  kind: PaymentAttemptKind;
  channel: ChannelName;
  amount_minor: string;
  currency: string;
  status: PaymentAuditResult;
  error_code: string | null;
  provider_reference: string | null;
  actor_id: string | null;
  correlation_id: string;
  started_at: Date;
  finished_at: Date | null;
}

/**
 * Auditoría fiscal de cobros para Finanzas (SGO2-21): lee directamente de
 * `payments.payment_attempts`, que ya es append-only en la práctica (ningún
 * código actualiza un intento una vez resuelto). No duplica datos en una tabla
 * paralela; solo agrega los índices necesarios para responder en <1 segundo.
 */
@Injectable()
export class PaymentAuditService {
  constructor(private readonly dataSource: DataSource) {}

  async query(options: PaymentAuditQueryOptions): Promise<PaymentAuditPage> {
    const { where, params } = this.buildWhere(options);
    const offset = (options.page - 1) * options.pageSize;

    const countRows: Array<{ total: string }> = await this.dataSource.query(
      `SELECT count(*) AS "total"
         FROM "payments"."payment_attempts" a
         JOIN "payments"."payments" p ON p."id" = a."payment_id"
         JOIN "orders"."orders" o ON o."id" = p."order_id"
        WHERE ${where}`,
      params,
    );
    const totalItems = Number(countRows[0]?.total ?? 0);

    const availablePages = Math.max(
      1,
      Math.ceil(totalItems / options.pageSize),
    );
    const maximumPages = Math.floor(MAX_QUERY_OFFSET / options.pageSize) + 1;
    const pageLimitReached = availablePages > maximumPages;

    const rows: AuditRow[] =
      offset > MAX_QUERY_OFFSET
        ? []
        : await this.dataSource.query(
            `SELECT a."id" AS "attempt_id", a."payment_id", p."order_id", o."order_number",
                    a."kind", a."channel", a."amount_minor", a."currency", a."status",
                    a."error_code", a."provider_reference", a."actor_id",
                    a."correlation_id", a."started_at", a."finished_at"
               FROM "payments"."payment_attempts" a
               JOIN "payments"."payments" p ON p."id" = a."payment_id"
               JOIN "orders"."orders" o ON o."id" = p."order_id"
              WHERE ${where}
              ORDER BY a."started_at" DESC, a."id" DESC
              LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
            [...params, options.pageSize, offset],
          );

    return {
      items: rows.map(mapAuditRow),
      page: options.page,
      pageSize: options.pageSize,
      totalItems,
      totalPages: Math.min(availablePages, maximumPages),
      pageLimitReached,
    };
  }

  private buildWhere(filters: PaymentAuditFilters): {
    where: string;
    params: unknown[];
  } {
    const conditions: string[] = ['1 = 1'];
    const params: unknown[] = [];

    if (filters.orderId) {
      params.push(filters.orderId);
      conditions.push(`p."order_id" = $${params.length}`);
    }
    if (filters.orderNumber) {
      params.push(filters.orderNumber);
      conditions.push(`o."order_number" = $${params.length}`);
    }
    if (filters.channel) {
      params.push(filters.channel);
      conditions.push(`a."channel" = $${params.length}`);
    }
    if (filters.kind) {
      params.push(filters.kind);
      conditions.push(`a."kind" = $${params.length}`);
    }
    if (filters.result) {
      params.push(filters.result);
      conditions.push(`a."status" = $${params.length}`);
    }
    if (filters.createdFrom) {
      params.push(filters.createdFrom);
      conditions.push(`a."started_at" >= $${params.length}`);
    }
    if (filters.createdBefore) {
      params.push(filters.createdBefore);
      conditions.push(`a."started_at" < $${params.length}`);
    }

    return { where: conditions.join(' AND '), params };
  }
}

function mapAuditRow(row: AuditRow): PaymentAuditEntryDto {
  const amountMinor = Number(row.amount_minor);
  const amount: Money = { amountMinor, currency: row.currency };
  return {
    attemptId: row.attempt_id,
    paymentId: row.payment_id,
    orderId: row.order_id,
    orderNumber: row.order_number,
    kind: row.kind,
    channel: row.channel,
    amount,
    amountFormatted: `${row.currency} ${(amountMinor / 100).toFixed(2)}`,
    result: row.status,
    errorCode: row.error_code,
    reference: row.provider_reference,
    actorId: row.actor_id,
    correlationId: row.correlation_id,
    createdAt: row.started_at.toISOString(),
    finishedAt: row.finished_at?.toISOString() ?? null,
  };
}
