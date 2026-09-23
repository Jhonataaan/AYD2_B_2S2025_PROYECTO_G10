import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import type { PosDeliveryStatus } from '@sgo/contracts';

export interface CreatePosDeliveryParams {
  id: string;
  eventId: string;
  storeId: string;
  movementId: string | null;
  skuId: string | null;
  outboxJobId: string;
  payloadVersion: number;
  correlationId: string;
}

export interface ListPosDeliveriesQuery {
  status?: PosDeliveryStatus;
  storeId?: string;
  sku?: string;
  page: number;
  limit: number;
}

export interface PosDeliveryRecord {
  id: string;
  eventId: string;
  storeId: string;
  movementId: string | null;
  skuId: string | null;
  skuCode: string | null;
  productName: string | null;
  ack: boolean;
  ackedAt: Date | null;
  outboxJobId: string;
  status: PosDeliveryStatus;
  attemptsInCycle: number;
  nextAttemptAt: Date | null;
  lastErrorSanitized: string | null;
  correlationId: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface PaginatedPosDeliveryRecords {
  data: PosDeliveryRecord[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

const SELECT_JOINED = `
  SELECT
    pd."id", pd."event_id", pd."store_id", pd."movement_id", pd."sku_id",
    s."code" AS sku_code, p."name" AS product_name,
    pd."ack", pd."acked_at", pd."outbox_job_id", pd."correlation_id",
    pd."created_at", pd."updated_at",
    oj."status" AS job_status, oj."attempts_in_cycle", oj."next_attempt_at",
    oj."last_error_sanitized"
  FROM "inventory"."pos_deliveries" pd
  INNER JOIN "integration"."outbox_jobs" oj ON oj."id" = pd."outbox_job_id"
  LEFT JOIN "catalog"."skus" s ON s."id" = pd."sku_id"
  LEFT JOIN "catalog"."products" p ON p."id" = s."product_id"
`;

interface JoinedRow {
  id: string;
  event_id: string;
  store_id: string;
  movement_id: string | null;
  sku_id: string | null;
  sku_code: string | null;
  product_name: string | null;
  ack: boolean;
  acked_at: Date | null;
  outbox_job_id: string;
  correlation_id: string;
  created_at: Date;
  updated_at: Date;
  job_status: PosDeliveryStatus;
  attempts_in_cycle: number;
  next_attempt_at: Date | null;
  last_error_sanitized: string | null;
}

/**
 * Registro de negocio de entregas POS: delgado a propósito. "status" /
 * "attemptsInCycle" / "nextAttemptAt" / "lastErrorSanitized" se leen SIEMPRE
 * por JOIN contra integration.outbox_jobs (única fuente de verdad); esta
 * tabla solo guarda lo que el Outbox no modela (ack del simulador, store/sku).
 */
@Injectable()
export class PosDeliveryStore {
  constructor(private readonly dataSource: DataSource) {}

  /** Debe llamarse dentro de la misma transacción que crea el movimiento y encola el job. */
  async createDeliveryRecord(
    manager: EntityManager,
    params: CreatePosDeliveryParams,
  ): Promise<void> {
    await manager.query(
      `INSERT INTO "inventory"."pos_deliveries" (
        "id", "event_id", "store_id", "movement_id", "sku_id",
        "outbox_job_id", "payload_version", "correlation_id"
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT ("event_id", "store_id") DO NOTHING;`,
      [
        params.id,
        params.eventId,
        params.storeId,
        params.movementId,
        params.skuId,
        params.outboxJobId,
        params.payloadVersion,
        params.correlationId,
      ],
    );
  }

  async markAcked(eventId: string, storeId: string): Promise<void> {
    await this.dataSource.query(
      `UPDATE "inventory"."pos_deliveries"
       SET "ack" = true, "acked_at" = now(), "updated_at" = now()
       WHERE "event_id" = $1 AND "store_id" = $2;`,
      [eventId, storeId],
    );
  }

  async getByEventAndStore(
    eventId: string,
    storeId: string,
  ): Promise<PosDeliveryRecord | null> {
    const rows: JoinedRow[] = await this.dataSource.query(
      `${SELECT_JOINED} WHERE pd."event_id" = $1 AND pd."store_id" = $2 LIMIT 1;`,
      [eventId, storeId],
    );
    return rows[0] ? this.toRecord(rows[0]) : null;
  }

  async getById(id: string): Promise<PosDeliveryRecord | null> {
    const rows: JoinedRow[] = await this.dataSource.query(
      `${SELECT_JOINED} WHERE pd."id" = $1 LIMIT 1;`,
      [id],
    );
    return rows[0] ? this.toRecord(rows[0]) : null;
  }

  async listDeliveries(
    query: ListPosDeliveriesQuery,
  ): Promise<PaginatedPosDeliveryRecords> {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const offset = (page - 1) * limit;

    const where: string[] = [];
    const params: unknown[] = [];

    if (query.status) {
      params.push(query.status);
      where.push(`oj."status" = $${params.length}`);
    }
    if (query.storeId) {
      params.push(query.storeId);
      where.push(`pd."store_id" = $${params.length}`);
    }
    if (query.sku) {
      params.push(query.sku);
      where.push(`(pd."sku_id"::text = $${params.length} OR s."code" = $${params.length})`);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    const countRows = await this.dataSource.query(
      `SELECT COUNT(*) AS total
       FROM "inventory"."pos_deliveries" pd
       INNER JOIN "integration"."outbox_jobs" oj ON oj."id" = pd."outbox_job_id"
       LEFT JOIN "catalog"."skus" s ON s."id" = pd."sku_id"
       ${whereSql};`,
      params,
    );
    const total = Number.parseInt(countRows[0]?.total ?? '0', 10);

    const rows: JoinedRow[] = await this.dataSource.query(
      `${SELECT_JOINED}
       ${whereSql}
       ORDER BY pd."created_at" DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2};`,
      [...params, limit, offset],
    );

    return {
      data: rows.map((row) => this.toRecord(row)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  private toRecord(row: JoinedRow): PosDeliveryRecord {
    return {
      id: row.id,
      eventId: row.event_id,
      storeId: row.store_id,
      movementId: row.movement_id,
      skuId: row.sku_id,
      skuCode: row.sku_code,
      productName: row.product_name,
      ack: row.ack,
      ackedAt: row.acked_at,
      outboxJobId: row.outbox_job_id,
      status: row.job_status,
      attemptsInCycle: row.attempts_in_cycle,
      nextAttemptAt: row.next_attempt_at,
      lastErrorSanitized: row.last_error_sanitized,
      correlationId: row.correlation_id,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }
}
