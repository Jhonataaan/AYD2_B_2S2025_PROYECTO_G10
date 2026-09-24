import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import type {
  CreateInventoryMovementDto,
  InventoryBalanceDto,
  InventoryBalanceRowDto,
  InventoryMovementDto,
  InventoryMovementsQueryDto,
  InventoryQueryDto,
  LocationType,
  MovementType,
  OperationContext,
  PaginatedInventoryBalancesResponse,
  PaginatedInventoryMovementsResponse,
  PosInventoryEventJobPayload,
  ProductRef,
  SkuAvailabilityDto,
} from '@sgo/contracts';
import { POS_INVENTORY_EVENT_JOB_TYPE } from '@sgo/contracts';
import { OutboxService } from '@sgo/outbox';
import { PosDeliveryStore } from '@sgo/pos-integration';
import type { InventoryUseCases } from './ports/inventory-use-cases.port.js';

const UNIQUE_VIOLATION = '23505';
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface SkuRow {
  sku_id: string;
  sku_code: string;
  sku_attributes: Record<string, string> | null;
  product_id: string;
  product_name: string;
  price_amount: string;
  price_currency: string;
}

interface LocationRow {
  id: string;
  name: string;
  type: LocationType;
  active: boolean;
}

interface BalanceRow {
  physical: number;
  reserved: number;
}

interface MovementRow {
  id: string;
  sku_id: string;
  location_id: string;
  type: MovementType;
  quantity: number;
  reason: string;
  actor_user_id: string | null;
  actor_system: string | null;
  correlation_id: string;
  idempotency_key: string;
  physical_after: number;
  reserved_after: number;
  created_at: string;
}

function decimalToMinor(value: string | number | null | undefined): number {
  const normalized = String(value ?? '0').trim();
  const [whole = '0', fraction = ''] = normalized.split('.');
  const sign = whole.startsWith('-') ? -1 : 1;
  const absoluteWhole = whole.replace('-', '') || '0';
  const cents = `${fraction}00`.slice(0, 2);
  return sign * (Number(absoluteWhole) * 100 + Number(cents));
}

@Injectable()
export class InventoryService implements InventoryUseCases {
  constructor(
    private readonly dataSource: DataSource,
    private readonly outboxService: OutboxService,
    private readonly posDeliveryStore: PosDeliveryStore,
  ) { }

  async listBalances(
    query: InventoryQueryDto,
  ): Promise<PaginatedInventoryBalancesResponse> {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const offset = (page - 1) * limit;

    const where: string[] = [];
    const params: unknown[] = [];

    if (query.q?.trim()) {
      params.push(`%${query.q.trim().toLowerCase()}%`);
      where.push(
        `(LOWER(s."code") LIKE $${params.length} OR LOWER(p."name") LIKE $${params.length})`,
      );
    }
    if (query.locationId?.trim()) {
      params.push(query.locationId.trim());
      where.push(`ib."location_id" = $${params.length}`);
    }
    if (query.locationType) {
      params.push(query.locationType);
      where.push(`l."type" = $${params.length}`);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    const countRows = await this.dataSource.query(
      `SELECT COUNT(*) AS total
       FROM "inventory"."inventory_balances" ib
       INNER JOIN "inventory"."locations" l ON l."id" = ib."location_id"
       INNER JOIN "catalog"."skus" s ON s."id" = ib."sku_id"
       INNER JOIN "catalog"."products" p ON p."id" = s."product_id"
       ${whereSql};`,
      params,
    );
    const total = Number.parseInt(countRows[0]?.total ?? '0', 10);

    const dataRows = await this.dataSource.query(
      `SELECT
         ib."sku_id", s."code" AS sku_code, s."attributes" AS sku_attributes,
         p."id" AS product_id, p."name" AS product_name,
         COALESCE(pp."amount", 0) AS price_amount,
         COALESCE(pp."currency", 'GTQ') AS price_currency,
         l."id" AS location_id, l."name" AS location_name, l."type" AS location_type,
         ib."physical", ib."reserved", ib."updated_at"
       FROM "inventory"."inventory_balances" ib
       INNER JOIN "inventory"."locations" l ON l."id" = ib."location_id"
       INNER JOIN "catalog"."skus" s ON s."id" = ib."sku_id"
       INNER JOIN "catalog"."products" p ON p."id" = s."product_id"
       LEFT JOIN "catalog"."product_prices" pp ON pp."sku_id" = s."id" AND pp."is_current" = true
       ${whereSql}
       ORDER BY p."name" ASC, l."id" ASC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2};`,
      [...params, limit, offset],
    );

    const data: InventoryBalanceRowDto[] = dataRows.map((row: any) => ({
      skuId: row.sku_id,
      skuCode: row.sku_code,
      product: this.buildProductRef(row),
      location: {
        id: row.location_id,
        name: row.location_name,
        type: row.location_type,
      },
      physical: row.physical,
      reserved: row.reserved,
      available: row.physical - row.reserved,
      updatedAt: new Date(row.updated_at).toISOString(),
    }));

    return {
      data,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async getSkuAvailability(
    skuIdentifier: string,
  ): Promise<SkuAvailabilityDto> {
    const sku = await this.resolveSku(skuIdentifier);
    if (!sku) {
      throw new NotFoundException('El SKU especificado no existe.');
    }

    const rows = await this.dataSource.query(
      `SELECT
         l."id" AS location_id, l."name" AS location_name, l."type" AS location_type,
         COALESCE(ib."physical", 0) AS physical,
         COALESCE(ib."reserved", 0) AS reserved,
         COALESCE(ib."updated_at", now()) AS updated_at
       FROM "inventory"."locations" l
       LEFT JOIN "inventory"."inventory_balances" ib
         ON ib."location_id" = l."id" AND ib."sku_id" = $1
       WHERE l."active" = true
       ORDER BY l."type" ASC, l."id" ASC;`,
      [sku.sku_id],
    );

    const balances: InventoryBalanceDto[] = rows.map((row: any) => ({
      location: {
        id: row.location_id,
        name: row.location_name,
        type: row.location_type,
      },
      physical: row.physical,
      reserved: row.reserved,
      available: row.physical - row.reserved,
      updatedAt: new Date(row.updated_at).toISOString(),
    }));

    const totalPhysical = balances.reduce((sum, b) => sum + b.physical, 0);
    const totalReserved = balances.reduce((sum, b) => sum + b.reserved, 0);

    return {
      skuId: sku.sku_id,
      skuCode: sku.sku_code,
      product: this.buildProductRef(sku),
      totalPhysical,
      totalReserved,
      totalAvailable: totalPhysical - totalReserved,
      balances,
    };
  }

  async createMovement(
    dto: CreateInventoryMovementDto,
    actorId: string,
    context: OperationContext,
  ): Promise<InventoryMovementDto> {
    if (!context.idempotencyKey) {
      throw new BadRequestException(
        'Se requiere un Idempotency-Key para registrar movimientos de inventario.',
      );
    }

    const existing = await this.findMovementByIdempotencyKey(
      context.idempotencyKey,
    );
    if (existing) {
      return existing;
    }

    const location = await this.resolveLocation(dto.locationId);
    if (!location) {
      throw new NotFoundException(
        `La ubicación ${dto.locationId} no existe o está inactiva.`,
      );
    }

    const sku = await this.resolveSku(dto.skuId);
    if (!sku) {
      throw new NotFoundException('El SKU especificado no existe.');
    }

    const delta = this.resolveSignedDelta(dto.type, dto.quantity);

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      await queryRunner.query(
        `INSERT INTO "inventory"."inventory_balances" ("sku_id", "location_id", "physical", "reserved")
         VALUES ($1, $2, 0, 0)
         ON CONFLICT ("sku_id", "location_id") DO NOTHING;`,
        [sku.sku_id, location.id],
      );

      const [balance]: BalanceRow[] = await queryRunner.query(
        `SELECT "physical", "reserved" FROM "inventory"."inventory_balances"
         WHERE "sku_id" = $1 AND "location_id" = $2
         FOR UPDATE;`,
        [sku.sku_id, location.id],
      );

      const newPhysical = balance.physical + delta;
      if (newPhysical < 0 || newPhysical < balance.reserved) {
        throw new ConflictException(
          'Stock físico insuficiente para completar el movimiento (INSUFFICIENT_PHYSICAL_STOCK).',
        );
      }

      await queryRunner.query(
        `UPDATE "inventory"."inventory_balances"
         SET "physical" = $1, "updated_at" = now()
         WHERE "sku_id" = $2 AND "location_id" = $3;`,
        [newPhysical, sku.sku_id, location.id],
      );

      let movementRows: MovementRow[];
      try {
        movementRows = await queryRunner.query(
          `INSERT INTO "inventory"."inventory_movements" (
             "sku_id", "location_id", "type", "quantity", "reason",
             "actor_user_id", "correlation_id", "idempotency_key",
             "physical_after", "reserved_after"
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
           RETURNING *;`,
          [
            sku.sku_id,
            location.id,
            dto.type,
            delta,
            dto.reason,
            actorId,
            context.correlationId,
            context.idempotencyKey,
            newPhysical,
            balance.reserved,
          ],
        );
      } catch (error) {
        if (this.isUniqueViolation(error)) {
          // Otra transacción concurrente ganó la carrera con la misma
          // Idempotency-Key: no reintentar, devolver lo que quedó persistido.
          await queryRunner.rollbackTransaction();
          const winning = await this.findMovementByIdempotencyKey(
            context.idempotencyKey,
          );
          if (winning) return winning;
        }
        throw error;
      }

      const movement = movementRows[0];

      // Un evento por (movimiento, tienda), nunca un fan-out a las 32
      // tiendas: solo las ubicaciones STORE-XX tienen terminal POS. Se
      // encola y registra dentro de la MISMA transacción del movimiento
      // para que ambos sean atómicos con él.
      if (location.type === 'STORE') {
        const deliveryId = randomUUID();
        const jobPayload: PosInventoryEventJobPayload = {
          eventId: movement.id,
          storeId: location.id,
          skuCode: sku.sku_code,
          movementType: dto.type,
          quantity: delta,
          movementId: movement.id,
        };

        const outboxJobId = await this.outboxService.enqueue(
          queryRunner.manager,
          {
            jobType: POS_INVENTORY_EVENT_JOB_TYPE,
            aggregateType: 'POS_DELIVERY',
            aggregateId: deliveryId,
            payloadVersion: 1,
            payload: jobPayload,
            deduplicationKey: `pos-delivery:${movement.id}`,
            correlationId: context.correlationId,
          },
        );

        await this.posDeliveryStore.createDeliveryRecord(queryRunner.manager, {
          id: deliveryId,
          eventId: movement.id,
          storeId: location.id,
          movementId: movement.id,
          skuId: sku.sku_id,
          outboxJobId,
          payloadVersion: 1,
          correlationId: context.correlationId,
        });
      }

      await queryRunner.commitTransaction();

      return this.mapMovement(movementRows[0], sku.sku_code);
    } catch (error) {
      if (!queryRunner.isTransactionActive) {
        // Ya se hizo rollback arriba (carrera de idempotencia).
      } else {
        await queryRunner.rollbackTransaction();
      }
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  async listMovementsForSku(
    skuIdentifier: string,
    query: InventoryMovementsQueryDto,
  ): Promise<PaginatedInventoryMovementsResponse> {
    const sku = await this.resolveSku(skuIdentifier);
    if (!sku) {
      throw new NotFoundException('El SKU especificado no existe.');
    }

    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const offset = (page - 1) * limit;

    const countRows = await this.dataSource.query(
      `SELECT COUNT(*) AS total FROM "inventory"."inventory_movements" WHERE "sku_id" = $1;`,
      [sku.sku_id],
    );
    const total = Number.parseInt(countRows[0]?.total ?? '0', 10);

    const rows: MovementRow[] = await this.dataSource.query(
      `SELECT * FROM "inventory"."inventory_movements"
       WHERE "sku_id" = $1
       ORDER BY "created_at" DESC
       LIMIT $2 OFFSET $3;`,
      [sku.sku_id, limit, offset],
    );

    return {
      data: rows.map((row) => this.mapMovement(row, sku.sku_code)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  private resolveSignedDelta(type: MovementType, quantity: number): number {
    if (type === 'INBOUND') {
      if (quantity <= 0) {
        throw new BadRequestException(
          'La cantidad de un movimiento INBOUND debe ser mayor a 0.',
        );
      }
      return quantity;
    }
    if (type === 'OUTBOUND') {
      if (quantity <= 0) {
        throw new BadRequestException(
          'La cantidad de un movimiento OUTBOUND debe ser mayor a 0 (el signo lo aplica el sistema).',
        );
      }
      return -quantity;
    }
    if (quantity === 0) {
      throw new BadRequestException(
        'La cantidad de un movimiento ADJUSTMENT no puede ser 0.',
      );
    }
    return quantity;
  }

  private async resolveLocation(
    locationId: string,
  ): Promise<LocationRow | null> {
    const rows: LocationRow[] = await this.dataSource.query(
      `SELECT "id", "name", "type", "active" FROM "inventory"."locations"
       WHERE "id" = $1 AND "active" = true
       LIMIT 1;`,
      [locationId],
    );
    return rows[0] ?? null;
  }

  private async resolveSku(identifier: string): Promise<SkuRow | null> {
    const isUuid = UUID_PATTERN.test(identifier);
    const rows: SkuRow[] = await this.dataSource.query(
      `SELECT
         s."id" AS sku_id, s."code" AS sku_code, s."attributes" AS sku_attributes,
         p."id" AS product_id, p."name" AS product_name,
         COALESCE(pp."amount", 0) AS price_amount,
         COALESCE(pp."currency", 'GTQ') AS price_currency
       FROM "catalog"."skus" s
       INNER JOIN "catalog"."products" p ON p."id" = s."product_id"
       LEFT JOIN "catalog"."product_prices" pp ON pp."sku_id" = s."id" AND pp."is_current" = true
       WHERE (${isUuid ? 's."id" = $1' : 's."code" = $1'}) AND s."active" = true
       LIMIT 1;`,
      [identifier.trim()],
    );
    return rows[0] ?? null;
  }

  private async findMovementByIdempotencyKey(
    idempotencyKey: string,
  ): Promise<InventoryMovementDto | null> {
    const rows: (MovementRow & { sku_code: string })[] =
      await this.dataSource.query(
        `SELECT m.*, s."code" AS sku_code
         FROM "inventory"."inventory_movements" m
         INNER JOIN "catalog"."skus" s ON s."id" = m."sku_id"
         WHERE m."idempotency_key" = $1
         LIMIT 1;`,
        [idempotencyKey],
      );
    const row = rows[0];
    return row ? this.mapMovement(row, row.sku_code) : null;
  }

  private buildProductRef(row: SkuRow): ProductRef {
    return {
      productId: row.product_id,
      skuId: row.sku_id,
      sku: row.sku_code,
      name: row.product_name,
      unitPrice: {
        amountMinor: decimalToMinor(row.price_amount),
        currency: row.price_currency,
      },
      attributes: row.sku_attributes ?? undefined,
    };
  }

  private mapMovement(row: MovementRow, skuCode: string): InventoryMovementDto {
    return {
      id: row.id,
      skuId: row.sku_id,
      skuCode,
      locationId: row.location_id,
      type: row.type,
      quantity: row.quantity,
      reason: row.reason,
      actorId: row.actor_user_id,
      actorSystem: row.actor_system ?? null,
      correlationId: row.correlation_id,
      idempotencyKey: row.idempotency_key,
      physicalAfter: row.physical_after,
      reservedAfter: row.reserved_after,
      availableAfter: row.physical_after - row.reserved_after,
      createdAt: new Date(row.created_at).toISOString(),
    };
  }

  private isUniqueViolation(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: string }).code === UNIQUE_VIOLATION
    );
  }
}
