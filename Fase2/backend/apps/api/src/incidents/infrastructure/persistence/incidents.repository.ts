import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, Repository } from 'typeorm';
import type { EntityManager } from 'typeorm';
import type { IncidentQueryDto, PaginatedIncidentsResultDto } from '@sgo/contracts';
import type { Incident } from '../../domain/incident.js';
import type { IncidentItem } from '../../domain/incident-item.js';
import type {
  CreateIncidentRecord,
  IncidentRepositoryPort,
} from '../../application/ports/incident-repository.port.js';
import { IncidentEntity } from './incident.entity.js';
import { IncidentItemEntity } from './incident-item.entity.js';

function returnedRows<T = any>(result: any): T[] {
  if (Array.isArray(result) && Array.isArray(result[0])) {
    return result[0];
  }
  if (Array.isArray(result)) {
    return result;
  }
  if (result && Array.isArray(result.rows)) {
    return result.rows;
  }
  return [];
}

@Injectable()
export class IncidentsRepository implements IncidentRepositoryPort {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(IncidentEntity)
    private readonly incidentRepo: Repository<IncidentEntity>,
    @InjectRepository(IncidentItemEntity)
    private readonly itemRepo: Repository<IncidentItemEntity>,
  ) {}

  async generateNextIncidentNumber(manager: EntityManager): Promise<string> {
    const year = new Date().getFullYear();
    // El bloqueo por año se mantiene hasta confirmar la transacción de creación.
    await manager.query(
      `SELECT pg_advisory_xact_lock(hashtext('ayd2:support:incident-number'), $1::integer);`,
      [year],
    );
    const result = await manager.query(
      `SELECT COUNT(id) AS count FROM "support"."incidents" WHERE "incident_number" LIKE $1;`,
      [`INC-${year}-%`],
    );
    const count = parseInt(result[0]?.count || '0', 10) + 1;
    return `INC-${year}-${String(count).padStart(5, '0')}`;
  }

  async create(data: CreateIncidentRecord, manager?: any): Promise<Incident> {
    const executeInTx = async (txManager: any) => {
      const incidentInsert = returnedRows(
        await txManager.query(
          `INSERT INTO "support"."incidents"
            ("incident_number", "order_id", "customer_id", "type", "status", "reason", "evidence_url", "refund_amount", "refund_currency")
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           RETURNING *;`,
          [
            data.incidentNumber,
            data.orderId,
            data.customerId,
            data.type,
            data.status,
            data.reason,
            data.evidenceUrl || null,
            data.refundAmount !== undefined && data.refundAmount !== null
              ? data.refundAmount
              : null,
            data.refundCurrency || 'GTQ',
          ],
        ),
      );

      const incidentRow = incidentInsert[0];
      const items: IncidentItem[] = [];

      for (const itm of data.items) {
        const itemInsert = returnedRows(
          await txManager.query(
            `INSERT INTO "support"."incident_items"
              ("incident_id", "order_item_id", "sku_id", "sku_code", "product_name", "quantity", "unit_price", "subtotal")
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
             RETURNING *;`,
            [
              incidentRow.id,
              itm.orderItemId,
              itm.skuId,
              itm.skuCode,
              itm.productName,
              itm.quantity,
              itm.unitPrice,
              itm.subtotal,
            ],
          ),
        );
        const itemRow = itemInsert[0];
        items.push({
          id: itemRow.id,
          incidentId: itemRow.incident_id,
          orderItemId: itemRow.order_item_id,
          skuId: itemRow.sku_id,
          skuCode: itemRow.sku_code,
          productName: itemRow.product_name,
          quantity: itemRow.quantity,
          unitPrice: parseFloat(itemRow.unit_price || '0'),
          subtotal: parseFloat(itemRow.subtotal || '0'),
          inventoryMovementId: itemRow.inventory_movement_id,
          createdAt: new Date(itemRow.created_at),
        });
      }

      return this.mapToDomain(incidentRow, items);
    };

    if (manager) {
      return await executeInTx(manager);
    }
    return await this.dataSource.transaction(executeInTx);
  }

  async findById(id: string): Promise<Incident | null> {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

    const query = `
      SELECT 
        inc.*,
        o."order_number" AS order_number,
        u."full_name" AS customer_name,
        u."email" AS customer_email
      FROM "support"."incidents" inc
      LEFT JOIN "orders"."orders" o ON o."id" = inc."order_id"
      LEFT JOIN "identity"."users" u ON u."id" = inc."customer_id"
      WHERE ${isUuid ? 'inc."id" = $1' : 'inc."incident_number" = $1'}
      LIMIT 1;
    `;

    const rows = await this.dataSource.query(query, [id]);
    if (!rows || rows.length === 0) return null;

    const row = rows[0];
    const items = await this.findItemsByIncidentId(row.id);
    return this.mapToDomain(row, items);
  }

  async findByIncidentNumber(incidentNumber: string): Promise<Incident | null> {
    return this.findById(incidentNumber);
  }

  async findByOrderId(orderId: string): Promise<Incident[]> {
    const query = `
      SELECT 
        inc.*,
        o."order_number" AS order_number,
        u."full_name" AS customer_name,
        u."email" AS customer_email
      FROM "support"."incidents" inc
      LEFT JOIN "orders"."orders" o ON o."id" = inc."order_id"
      LEFT JOIN "identity"."users" u ON u."id" = inc."customer_id"
      WHERE inc."order_id" = $1
      ORDER BY inc."created_at" DESC;
    `;

    const rows = await this.dataSource.query(query, [orderId]);
    const incidents: Incident[] = [];

    for (const row of rows) {
      const items = await this.findItemsByIncidentId(row.id);
      incidents.push(this.mapToDomain(row, items));
    }

    return incidents;
  }

  async findPaginated(query: IncidentQueryDto): Promise<PaginatedIncidentsResultDto> {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(query.limit) || 10));
    const offset = (page - 1) * limit;

    const whereClauses: string[] = ['1=1'];
    const params: any[] = [];
    let paramIndex = 1;

    if (query.type) {
      whereClauses.push(`inc."type" = $${paramIndex}`);
      params.push(query.type);
      paramIndex++;
    }

    if (query.status) {
      whereClauses.push(`inc."status" = $${paramIndex}`);
      params.push(query.status);
      paramIndex++;
    }

    if (query.orderId) {
      whereClauses.push(`inc."order_id" = $${paramIndex}`);
      params.push(query.orderId);
      paramIndex++;
    }

    if (query.customerId) {
      whereClauses.push(`inc."customer_id" = $${paramIndex}`);
      params.push(query.customerId);
      paramIndex++;
    }

    const whereSql = whereClauses.join(' AND ');

    const countResult = await this.dataSource.query(
      `SELECT COUNT(inc."id") AS total FROM "support"."incidents" inc WHERE ${whereSql};`,
      params,
    );
    const total = parseInt(countResult[0]?.total || '0', 10);
    const totalPages = Math.ceil(total / limit) || 1;

    const dataQuery = `
      SELECT 
        inc.*,
        o."order_number" AS order_number,
        u."full_name" AS customer_name,
        (SELECT COUNT(id) FROM "support"."incident_items" WHERE "incident_id" = inc."id") AS items_count
      FROM "support"."incidents" inc
      LEFT JOIN "orders"."orders" o ON o."id" = inc."order_id"
      LEFT JOIN "identity"."users" u ON u."id" = inc."customer_id"
      WHERE ${whereSql}
      ORDER BY inc."created_at" DESC
      LIMIT $${paramIndex} OFFSET $${paramIndex + 1};
    `;

    const rows = await this.dataSource.query(dataQuery, [...params, limit, offset]);

    const items = rows.map((r: any) => ({
      id: r.id,
      incidentNumber: r.incident_number,
      orderId: r.order_id,
      orderNumber: r.order_number,
      customerId: r.customer_id,
      customerName: r.customer_name,
      type: r.type,
      status: r.status,
      reason: r.reason,
      itemsCount: parseInt(r.items_count || '0', 10),
      refundAmount: r.refund_amount ? parseFloat(r.refund_amount) : undefined,
      refundAmountFormatted: r.refund_amount
        ? `Q ${parseFloat(r.refund_amount).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
        : undefined,
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    }));

    return {
      items,
      total,
      page,
      limit,
      totalPages,
    };
  }

  async updateStatus(
    id: string,
    status: string,
    resolutionNotes?: string | null,
    agentId?: string | null,
    refundPaymentId?: string | null,
    inventoryMovementId?: string | null,
    manager?: any,
  ): Promise<Incident> {
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        id,
      );

    const updateClauses: string[] = ['"status" = $1', '"updated_at" = NOW()'];
    const params: any[] = [status];
    let paramIndex = 2;

    if (resolutionNotes !== undefined) {
      updateClauses.push(`"resolution_notes" = $${paramIndex}`);
      params.push(resolutionNotes);
      paramIndex++;
    }

    if (agentId !== undefined) {
      updateClauses.push(`"assigned_agent_id" = $${paramIndex}`);
      params.push(agentId);
      paramIndex++;
    }

    if (refundPaymentId !== undefined) {
      updateClauses.push(`"refund_payment_id" = $${paramIndex}`);
      params.push(refundPaymentId);
      paramIndex++;
    }

    if (inventoryMovementId !== undefined) {
      updateClauses.push(`"inventory_movement_id" = $${paramIndex}`);
      params.push(inventoryMovementId);
      paramIndex++;
    }

    params.push(id);
    const sql = `
      UPDATE "support"."incidents"
      SET ${updateClauses.join(', ')}
      WHERE ${isUuid ? '"id"' : '"incident_number"'} = $${paramIndex}
      RETURNING *;
    `;

    const runner = manager || this.dataSource;
    const result = returnedRows(await runner.query(sql, params));
    if (!result || result.length === 0) {
      throw new Error(`Incident not found for update: ${id}`);
    }

    const row = result[0];
    const items = await this.findItemsByIncidentId(row.id);
    return this.mapToDomain(row, items);
  }

  async getReturnedQuantityForOrderItem(
    orderItemId: string,
    manager?: EntityManager,
  ): Promise<number> {
    const runner = manager ?? this.dataSource;
    const result = await runner.query(
      `SELECT COALESCE(SUM(ii."quantity"), 0) AS total_returned
       FROM "support"."incident_items" ii
       INNER JOIN "support"."incidents" inc ON inc."id" = ii."incident_id"
       WHERE ii."order_item_id" = $1
         AND inc."status" NOT IN ('REJECTED', 'CANCELLED');`,
      [orderItemId],
    );
    return parseInt(result[0]?.total_returned || '0', 10);
  }

  async linkInventoryMovementToItem(
    itemId: string,
    movementId: string,
  ): Promise<void> {
    const updateResult = await this.itemRepo.update(
      { id: itemId, inventoryMovementId: IsNull() },
      { inventoryMovementId: movementId },
    );

    if (updateResult.affected) {
      return;
    }

    const item = await this.itemRepo.findOneBy({ id: itemId });
    if (item?.inventoryMovementId === movementId) {
      return;
    }

    throw new Error(
      `No se pudo asociar el movimiento ${movementId} al ítem de incidencia ${itemId}.`,
    );
  }

  async countActiveIncidentsForOrder(
    orderId: string,
    manager?: EntityManager,
  ): Promise<number> {
    const runner = manager ?? this.dataSource;
    const result = await runner.query(
      `SELECT COUNT(id) AS count
       FROM "support"."incidents"
       WHERE "order_id" = $1
         AND "status" IN ('REPORTED', 'APPROVED', 'COMPENSATING_PENDING');`,
      [orderId],
    );
    return parseInt(result[0]?.count || '0', 10);
  }

  private async findItemsByIncidentId(incidentId: string): Promise<IncidentItem[]> {
    const itemRows = returnedRows(
      await this.dataSource.query(
        `SELECT * FROM "support"."incident_items" WHERE "incident_id" = $1 ORDER BY "created_at" ASC;`,
        [incidentId],
      ),
    );

    return itemRows.map((r: any) => ({
      id: r.id,
      incidentId: r.incident_id,
      orderItemId: r.order_item_id,
      skuId: r.sku_id,
      skuCode: r.sku_code,
      productName: r.product_name,
      quantity: r.quantity,
      unitPrice: parseFloat(r.unit_price || '0'),
      subtotal: parseFloat(r.subtotal || '0'),
      inventoryMovementId: r.inventory_movement_id,
      createdAt: new Date(r.created_at),
    }));
  }

  private mapToDomain(row: any, items: IncidentItem[]): Incident {
    const refundAmount = row.refund_amount ? parseFloat(row.refund_amount) : null;
    const createdAt = row.created_at ? new Date(row.created_at) : new Date();
    const updatedAt = row.updated_at ? new Date(row.updated_at) : new Date();
    return {
      id: row.id,
      incidentNumber: row.incident_number,
      orderId: row.order_id,
      orderNumber: row.order_number,
      customerId: row.customer_id,
      customerName: row.customer_name,
      customerEmail: row.customer_email,
      type: row.type,
      status: row.status,
      reason: row.reason,
      evidenceUrl: row.evidence_url,
      resolutionNotes: row.resolution_notes,
      refundAmount,
      refundCurrency: row.refund_currency || 'GTQ',
      refundPaymentId: row.refund_payment_id,
      inventoryMovementId: row.inventory_movement_id,
      assignedAgentId: row.assigned_agent_id,
      items,
      createdAt: !isNaN(createdAt.getTime()) ? createdAt : new Date(),
      updatedAt: !isNaN(updatedAt.getTime()) ? updatedAt : new Date(),
    };
  }
}
