import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { ErpBatchDetail, ErpBatchRecord, ErpBatchStatus, UnexportedSale } from './erp-export.types.js';

@Injectable()
export class ErpExportStore {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * Obtiene ventas confirmadas que NO esten vinculadas a ningun lote con estado ACCEPTED.
   */
  async findUnexportedSales(limit = 200): Promise<UnexportedSale[]> {
    const rows = await this.dataSource.query(
      `
      SELECT 
        o.id AS "orderId",
        o.order_number AS "orderNumber",
        o.total_amount AS "totalAmount",
        o.total_currency AS "currency",
        COALESCE(
          (SELECT sh.created_at FROM "orders"."order_status_history" sh 
           WHERE sh.order_id = o.id AND sh.new_status = 'CONFIRMED' 
           ORDER BY sh.created_at ASC LIMIT 1),
          o.created_at
        ) AS "confirmedAt",
        COALESCE(
          json_agg(
            json_build_object(
              'sku', oi.sku,
              'productName', oi.product_name,
              'quantity', oi.quantity,
              'unitPrice', oi.unit_price_amount::text,
              'subtotal', oi.subtotal_amount::text
            )
          ) FILTER (WHERE oi.id IS NOT NULL),
          '[]'::json
        ) AS items
      FROM "orders"."orders" o
      JOIN "orders"."order_items" oi ON oi.order_id = o.id
      WHERE o.status IN ('CONFIRMED', 'PREPARING', 'IN_TRANSIT', 'DELIVERED')
        AND NOT EXISTS (
          SELECT 1 
          FROM "billing"."erp_exported_sales" ees
          WHERE ees.order_id = o.id 
            AND ees.batch_status = 'ACCEPTED'
        )
      GROUP BY o.id, o.order_number, o.total_amount, o.total_currency, o.created_at
      ORDER BY "confirmedAt" ASC
      LIMIT $1
      `,
      [limit],
    );

    return rows.map((r: any) => ({
      orderId: r.orderId,
      orderNumber: r.orderNumber,
      confirmedAt: new Date(r.confirmedAt),
      totalAmount: String(r.totalAmount),
      currency: r.currency,
      items: typeof r.items === 'string' ? JSON.parse(r.items) : r.items,
    }));
  }

  /**
   * Registra un lote en estado PENDING y vincula las ventas en una sola transaccion.
   */
  async createBatch(params: {
    periodStart: Date;
    periodEnd: Date;
    format: 'CSV' | 'XML';
    sales: UnexportedSale[];
    payloadContent: string;
    checksum: string;
    totalAmount: string;
    idempotencyKey: string;
  }): Promise<string> {
    return await this.dataSource.transaction(async (manager) => {
      const [batch] = await manager.query(
        `
        INSERT INTO "billing"."erp_batches" (
          period_start, period_end, format, sales_count, total_amount,
          checksum, payload_content, status, attempts, idempotency_key, executed_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'PENDING', 1, $8, now())
        RETURNING id
        `,
        [
          params.periodStart,
          params.periodEnd,
          params.format,
          params.sales.length,
          params.totalAmount,
          params.checksum,
          params.payloadContent,
          params.idempotencyKey,
        ],
      );

      const batchId = batch.id;

      for (const sale of params.sales) {
        await manager.query(
          `
          INSERT INTO "billing"."erp_exported_sales" (
            batch_id, order_id, amount, batch_status
          ) VALUES ($1, $2, $3, 'PENDING')
          `,
          [batchId, sale.orderId, sale.totalAmount],
        );
      }

      return batchId;
    });
  }

  /**
   * Marca el lote como ACCEPTED tras recibir el ACK del receptor legacy.
   */
  async markBatchAccepted(
    batchId: string,
    externalBatchId: string,
    ackPayload: Record<string, unknown>,
  ): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      await manager.query(
        `
        UPDATE "billing"."erp_batches"
        SET status = 'ACCEPTED',
            external_batch_id = $2,
            ack_payload = $3,
            last_error_sanitized = NULL,
            updated_at = now()
        WHERE id = $1
        `,
        [batchId, externalBatchId, JSON.stringify(ackPayload)],
      );

      await manager.query(
        `
        UPDATE "billing"."erp_exported_sales"
        SET batch_status = 'ACCEPTED'
        WHERE batch_id = $1
        `,
        [batchId],
      );
    });
  }

  /**
   * Marca el lote como REJECTED o FAILED y actualiza los registros asociados.
   */
  async markBatchFailed(
    batchId: string,
    status: 'REJECTED' | 'FAILED',
    errorMessage: string,
    ackPayload?: Record<string, unknown>,
  ): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      await manager.query(
        `
        UPDATE "billing"."erp_batches"
        SET status = $2,
            last_error_sanitized = $3,
            ack_payload = $4,
            updated_at = now()
        WHERE id = $1
        `,
        [batchId, status, errorMessage.substring(0, 1000), ackPayload ? JSON.stringify(ackPayload) : null],
      );

      await manager.query(
        `
        UPDATE "billing"."erp_exported_sales"
        SET batch_status = $2
        WHERE batch_id = $1
        `,
        [batchId, status],
      );
    });
  }

  /**
   * Prepara un reintento del lote incrementando el contador de intentos.
   */
  async incrementBatchAttempts(batchId: string): Promise<ErpBatchRecord | null> {
    const [row] = await this.dataSource.query(
      `
      UPDATE "billing"."erp_batches"
      SET attempts = attempts + 1,
          status = 'PENDING',
          updated_at = now()
      WHERE id = $1 AND status IN ('FAILED', 'REJECTED')
      RETURNING *
      `,
      [batchId],
    );
    return row ? this.mapBatchRecord(row) : null;
  }

  /**
   * Lista lotes paginados para el panel de operaciones.
   */
  async listBatches(page = 1, limit = 10): Promise<{ items: ErpBatchRecord[]; total: number }> {
    const offset = (page - 1) * limit;
    const [countResult] = await this.dataSource.query(
      `SELECT count(*)::int AS total FROM "billing"."erp_batches"`,
    );
    const rows = await this.dataSource.query(
      `
      SELECT * FROM "billing"."erp_batches"
      ORDER BY created_at DESC
      LIMIT $1 OFFSET $2
      `,
      [limit, offset],
    );

    return {
      items: rows.map((r: any) => this.mapBatchRecord(r)),
      total: countResult?.total ?? 0,
    };
  }

  /**
   * Obtiene el detalle completo de un lote con sus ventas.
   */
  async findBatchDetail(batchId: string): Promise<ErpBatchDetail | null> {
    const [batch] = await this.dataSource.query(
      `SELECT * FROM "billing"."erp_batches" WHERE id = $1`,
      [batchId],
    );
    if (!batch) return null;

    const sales = await this.dataSource.query(
      `
      SELECT 
        ees.order_id AS "orderId",
        o.order_number AS "orderNumber",
        ees.amount::text AS "amount",
        ees.batch_status AS "batchStatus",
        o.created_at AS "confirmedAt"
      FROM "billing"."erp_exported_sales" ees
      JOIN "orders"."orders" o ON o.id = ees.order_id
      WHERE ees.batch_id = $1
      ORDER BY o.order_number ASC
      `,
      [batchId],
    );

    return {
      ...this.mapBatchRecord(batch),
      sales: sales.map((s: any) => ({
        orderId: s.orderId,
        orderNumber: s.orderNumber,
        amount: s.amount,
        batchStatus: s.batchStatus,
        confirmedAt: new Date(s.confirmedAt),
      })),
    };
  }

  private mapBatchRecord(r: any): ErpBatchRecord {
    return {
      id: r.id,
      periodStart: new Date(r.period_start),
      periodEnd: new Date(r.period_end),
      format: r.format,
      salesCount: Number(r.sales_count),
      totalAmount: String(r.total_amount),
      checksum: r.checksum,
      payloadContent: r.payload_content,
      status: r.status,
      attempts: Number(r.attempts),
      idempotencyKey: r.idempotency_key,
      externalBatchId: r.external_batch_id,
      ackPayload: r.ack_payload,
      lastErrorSanitized: r.last_error_sanitized,
      executedAt: r.executed_at ? new Date(r.executed_at) : null,
      createdAt: new Date(r.created_at),
      updatedAt: new Date(r.updated_at),
    };
  }
}