import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource, type EntityManager, type QueryRunner } from 'typeorm';
import type { ReservationStatus } from '@sgo/contracts';

const UNIQUE_VIOLATION = '23505';
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ReservationRequestItem {
  skuId: string;
  quantity: number;
}

export interface ReservationItemRecord {
  skuId: string;
  skuCode: string;
  productName: string;
  quantity: number;
  locationId: string;
}

export interface ReservationRecord {
  id: string;
  status: ReservationStatus;
  expiresAt: Date;
  cartId: string | null;
  customerId: string;
  channel: 'WEB' | 'CALL_CENTER';
  items: ReservationItemRecord[];
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateReservationParams {
  customerId: string;
  channel: 'WEB' | 'CALL_CENTER';
  cartId: string | null;
  items: ReservationRequestItem[];
  ttlSeconds: number;
  idempotencyKey: string;
  correlationId: string;
}

export interface ListReservationsQuery {
  status?: ReservationStatus;
  customerId?: string;
  sku?: string;
  orderId?: string;
  page: number;
  limit: number;
}

export interface PaginatedReservationRecords {
  data: ReservationRecord[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

/** Exactamente uno de los dos actores: un usuario o un proceso del sistema. */
export interface FulfillReservationParams {
  actorId?: string;
  actorSystem?: string;
  correlationId: string;
}

export interface FulfilledMovement {
  skuId: string;
  skuCode: string;
  locationId: string;
  locationType: 'DC' | 'STORE';
  quantity: number;
  movementId: string;
  physicalAfter: number;
  reservedAfter: number;
}

export interface FulfillReservationResult {
  reservationId: string;
  alreadyFulfilled: boolean;
  items: FulfilledMovement[];
}

interface ReservationRow {
  id: string;
  status: ReservationStatus;
  expires_at: Date;
  cart_id: string | null;
  customer_id: string;
  channel: 'WEB' | 'CALL_CENTER';
  created_at: Date;
  updated_at: Date;
}

interface SkuRow {
  sku_id: string;
  sku_code: string;
  product_name: string;
}

/**
 * Acceso propio a `inventory.inventory_balances`/`inventory.reservations` con
 * locking manual (no via InventoryService: reservas y movimientos son dueños
 * de columnas distintas de la misma tabla — "reserved" vs. "physical" — y
 * mezclarlos en un solo servicio acoplaría dos ciclos de vida distintos).
 * Vive en una lib compartida porque tanto la API (adaptador del puerto +
 * endpoints HTTP) como el worker (barrido de expiración) la necesitan sin
 * pasar por HTTP.
 */
@Injectable()
export class ReservationsStore {
  constructor(private readonly dataSource: DataSource) {}

  async createReservation(
    params: CreateReservationParams,
  ): Promise<ReservationRecord> {
    if (!params.items || params.items.length === 0) {
      throw new BadRequestException(
        'La reserva debe incluir al menos un ítem.',
      );
    }

    const existing = await this.findByIdempotencyKey(params.idempotencyKey);
    if (existing) return existing;

    const resolved = await Promise.all(
      params.items.map(async (item) => {
        const sku = await this.resolveSku(item.skuId);
        if (!sku) {
          throw new NotFoundException(
            `El SKU ${item.skuId} no existe o está inactivo.`,
          );
        }
        return { ...sku, quantity: item.quantity };
      }),
    );

    // Orden ascendente por sku_id: mismo criterio de locking que
    // consumeReservation/releaseReservation/expireDueReservations, para que
    // dos transacciones concurrentes con SKUs solapados nunca hagan deadlock.
    resolved.sort((a, b) => a.sku_id.localeCompare(b.sku_id));

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    const reservationId = randomUUID();
    const expiresAt = new Date(Date.now() + params.ttlSeconds * 1000);
    const assigned: ReservationItemRecord[] = [];

    try {
      for (const item of resolved) {
        const balances: Array<{
          location_id: string;
          physical: number;
          reserved: number;
        }> = await queryRunner.query(
          `SELECT ib."location_id", ib."physical", ib."reserved"
           FROM "inventory"."inventory_balances" ib
           INNER JOIN "inventory"."locations" l ON l."id" = ib."location_id"
           WHERE ib."sku_id" = $1 AND l."active" = true
           ORDER BY l."type" ASC, ib."location_id" ASC
           FOR UPDATE OF ib;`,
          [item.sku_id],
        );

        const chosen = balances.find(
          (b) => b.physical - b.reserved >= item.quantity,
        );
        if (!chosen) {
          throw new ConflictException(
            `Stock insuficiente para reservar el SKU ${item.sku_code} (INSUFFICIENT_STOCK).`,
          );
        }

        await queryRunner.query(
          `UPDATE "inventory"."inventory_balances"
           SET "reserved" = "reserved" + $1, "updated_at" = now()
           WHERE "sku_id" = $2 AND "location_id" = $3;`,
          [item.quantity, item.sku_id, chosen.location_id],
        );

        assigned.push({
          skuId: item.sku_id,
          skuCode: item.sku_code,
          productName: item.product_name,
          quantity: item.quantity,
          locationId: chosen.location_id,
        });
      }

      await queryRunner.query(
        `INSERT INTO "inventory"."reservations" (
          "id", "cart_id", "customer_id", "channel", "status", "expires_at",
          "correlation_id", "idempotency_key"
        ) VALUES ($1, $2, $3, $4, 'ACTIVE', $5, $6, $7);`,
        [
          reservationId,
          params.cartId,
          params.customerId,
          params.channel,
          expiresAt,
          params.correlationId,
          params.idempotencyKey,
        ],
      );

      for (const item of assigned) {
        await queryRunner.query(
          `INSERT INTO "inventory"."reservation_items" (
            "reservation_id", "sku_id", "location_id", "quantity"
          ) VALUES ($1, $2, $3, $4);`,
          [reservationId, item.skuId, item.locationId, item.quantity],
        );
      }

      await queryRunner.commitTransaction();
    } catch (error) {
      if (queryRunner.isTransactionActive) {
        await queryRunner.rollbackTransaction();
      }
      if (this.isUniqueViolation(error)) {
        const winning = await this.findByIdempotencyKey(
          params.idempotencyKey,
        );
        if (winning) return winning;
      }
      throw error;
    } finally {
      await queryRunner.release();
    }

    return {
      id: reservationId,
      status: 'ACTIVE',
      expiresAt,
      cartId: params.cartId,
      customerId: params.customerId,
      channel: params.channel,
      items: assigned,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  }

  async getReservation(id: string): Promise<ReservationRecord | null> {
    const rows: ReservationRow[] = await this.dataSource.query(
      `SELECT * FROM "inventory"."reservations" WHERE "id" = $1 LIMIT 1;`,
      [id],
    );
    if (!rows[0]) return null;
    return this.toRecord(rows[0], await this.loadItems(id));
  }

  async listReservations(
    query: ListReservationsQuery,
  ): Promise<PaginatedReservationRecords> {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 20));
    const offset = (page - 1) * limit;

    const where: string[] = [];
    const params: unknown[] = [];

    if (query.status) {
      params.push(query.status);
      where.push(`r."status" = $${params.length}`);
    }
    if (query.customerId) {
      params.push(query.customerId);
      where.push(`r."customer_id" = $${params.length}`);
    }
    if (query.orderId) {
      params.push(query.orderId);
      where.push(
        `r."id" = (SELECT "reservation_id" FROM "orders"."orders" WHERE "id" = $${params.length})`,
      );
    }
    if (query.sku) {
      params.push(query.sku);
      where.push(
        `EXISTS (
          SELECT 1 FROM "inventory"."reservation_items" ri
          INNER JOIN "catalog"."skus" s ON s."id" = ri."sku_id"
          WHERE ri."reservation_id" = r."id" AND (s."id"::text = $${params.length} OR s."code" = $${params.length})
        )`,
      );
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

    const countRows = await this.dataSource.query(
      `SELECT COUNT(*) AS total FROM "inventory"."reservations" r ${whereSql};`,
      params,
    );
    const total = Number.parseInt(countRows[0]?.total ?? '0', 10);

    const rows: ReservationRow[] = await this.dataSource.query(
      `SELECT r.* FROM "inventory"."reservations" r
       ${whereSql}
       ORDER BY r."created_at" DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2};`,
      [...params, limit, offset],
    );

    const data = await Promise.all(
      rows.map(async (row) => this.toRecord(row, await this.loadItems(row.id))),
    );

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

  /** Idempotente: repetir sobre una reserva ya CONSUMED no vuelve a tocar nada. */
  async consumeReservation(id: string): Promise<ReservationRecord> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    let outcome: 'ok' | 'expired' | 'blocked' | null = null;
    let blockedStatus: ReservationStatus | null = null;

    try {
      const [row]: ReservationRow[] = await queryRunner.query(
        `SELECT * FROM "inventory"."reservations" WHERE "id" = $1 FOR UPDATE;`,
        [id],
      );
      if (!row) {
        await queryRunner.rollbackTransaction();
        throw new NotFoundException('La reserva no existe.');
      }

      if (row.status === 'CONSUMED') {
        outcome = 'ok';
      } else if (
        row.status === 'ACTIVE' &&
        new Date(row.expires_at).getTime() <= Date.now()
      ) {
        await this.expireLocked(queryRunner, id);
        outcome = 'expired';
      } else if (row.status !== 'ACTIVE') {
        outcome = 'blocked';
        blockedStatus = row.status;
      } else {
        await queryRunner.query(
          `UPDATE "inventory"."reservations"
           SET "status" = 'CONSUMED', "updated_at" = now()
           WHERE "id" = $1;`,
          [id],
        );
        outcome = 'ok';
      }

      await queryRunner.commitTransaction();
    } catch (error) {
      if (queryRunner.isTransactionActive) {
        await queryRunner.rollbackTransaction();
      }
      throw error;
    } finally {
      await queryRunner.release();
    }

    if (outcome === 'expired') {
      throw new ConflictException(
        'La reserva ya expiró y no puede consumirse (RESERVATION_EXPIRED).',
      );
    }
    if (outcome === 'blocked') {
      const label = blockedStatus === 'RELEASED' ? 'liberada' : 'expirada';
      throw new ConflictException(
        `La reserva ya fue ${label} y no puede consumirse (RESERVATION_EXPIRED).`,
      );
    }

    const record = await this.getReservation(id);
    if (!record) throw new NotFoundException('La reserva no existe.');
    return record;
  }

  /** Idempotente: repetir sobre una reserva ya RELEASED/EXPIRED no vuelve a tocar el stock. */
  async releaseReservation(id: string): Promise<ReservationRecord> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    let blocked = false;

    try {
      const [row]: ReservationRow[] = await queryRunner.query(
        `SELECT * FROM "inventory"."reservations" WHERE "id" = $1 FOR UPDATE;`,
        [id],
      );
      if (!row) {
        await queryRunner.rollbackTransaction();
        throw new NotFoundException('La reserva no existe.');
      }

      if (row.status === 'RELEASED' || row.status === 'EXPIRED') {
        // No-op idempotente: el stock ya se liberó antes.
      } else if (row.status === 'CONSUMED') {
        blocked = true;
      } else if (new Date(row.expires_at).getTime() <= Date.now()) {
        await this.expireLocked(queryRunner, id);
      } else {
        await this.releaseLocked(queryRunner, id);
      }

      await queryRunner.commitTransaction();
    } catch (error) {
      if (queryRunner.isTransactionActive) {
        await queryRunner.rollbackTransaction();
      }
      throw error;
    } finally {
      await queryRunner.release();
    }

    if (blocked) {
      throw new ConflictException(
        'La reserva ya fue consumida y no puede liberarse.',
      );
    }

    const record = await this.getReservation(id);
    if (!record) throw new NotFoundException('La reserva no existe.');
    return record;
  }

  /**
   * Salida física (OUTBOUND) de una reserva CONSUMED: descuenta physical y
   * reserved a la vez en la ubicación asignada a cada ítem, y deja un
   * movimiento auditable en inventory_movements. Idempotente por ítem vía
   * `inventory_movements.idempotency_key` (`reservation-fulfill:<id>:<sku>`),
   * sin columna nueva en reservations. `onMovement` corre dentro de la misma
   * transacción (p. ej. para encolar el evento POS de una tienda).
   */
  async fulfillReservation(
    id: string,
    params: FulfillReservationParams,
    onMovement?: (
      manager: EntityManager,
      movement: FulfilledMovement,
    ) => Promise<void>,
  ): Promise<FulfillReservationResult> {
    if (!params.actorId && !params.actorSystem) {
      throw new BadRequestException(
        'Se requiere un actor (usuario o sistema) para despachar inventario.',
      );
    }

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    const fulfilled: FulfilledMovement[] = [];
    let alreadyFulfilled = true;

    try {
      // Mismo orden de locking que consume/release: primero la fila de la
      // reserva, luego los saldos ascendente por sku_id.
      const [row]: ReservationRow[] = await queryRunner.query(
        `SELECT * FROM "inventory"."reservations" WHERE "id" = $1 FOR UPDATE;`,
        [id],
      );
      if (!row) {
        throw new NotFoundException('La reserva no existe.');
      }
      if (row.status !== 'CONSUMED') {
        throw new ConflictException(
          `Solo una reserva CONSUMED puede despacharse; estado actual ${row.status} (RESERVATION_NOT_CONSUMED).`,
        );
      }

      const items: Array<{
        sku_id: string;
        sku_code: string;
        location_id: string;
        location_type: 'DC' | 'STORE';
        quantity: number;
      }> = await queryRunner.query(
        `SELECT ri."sku_id", s."code" AS sku_code, ri."location_id",
                l."type" AS location_type, ri."quantity"
         FROM "inventory"."reservation_items" ri
         INNER JOIN "catalog"."skus" s ON s."id" = ri."sku_id"
         INNER JOIN "inventory"."locations" l ON l."id" = ri."location_id"
         WHERE ri."reservation_id" = $1
         ORDER BY ri."sku_id" ASC;`,
        [id],
      );

      for (const item of items) {
        const idempotencyKey = `reservation-fulfill:${id}:${item.sku_id}`;
        const [previous]: Array<{
          id: string;
          physical_after: number;
          reserved_after: number;
        }> = await queryRunner.query(
          `SELECT "id", "physical_after", "reserved_after"
           FROM "inventory"."inventory_movements"
           WHERE "idempotency_key" = $1 LIMIT 1;`,
          [idempotencyKey],
        );
        if (previous) {
          fulfilled.push({
            skuId: item.sku_id,
            skuCode: item.sku_code,
            locationId: item.location_id,
            locationType: item.location_type,
            quantity: item.quantity,
            movementId: previous.id,
            physicalAfter: previous.physical_after,
            reservedAfter: previous.reserved_after,
          });
          continue;
        }
        alreadyFulfilled = false;

        const [balance]: Array<{ physical: number; reserved: number }> =
          await queryRunner.query(
            `SELECT "physical", "reserved" FROM "inventory"."inventory_balances"
             WHERE "sku_id" = $1 AND "location_id" = $2
             FOR UPDATE;`,
            [item.sku_id, item.location_id],
          );
        if (
          !balance ||
          balance.reserved < item.quantity ||
          balance.physical < item.quantity
        ) {
          throw new ConflictException(
            `El saldo de ${item.sku_code} en ${item.location_id} no cubre la reserva a despachar (FULFILLMENT_BALANCE_MISMATCH).`,
          );
        }

        const physicalAfter = balance.physical - item.quantity;
        const reservedAfter = balance.reserved - item.quantity;

        await queryRunner.query(
          `UPDATE "inventory"."inventory_balances"
           SET "physical" = $1, "reserved" = $2, "updated_at" = now()
           WHERE "sku_id" = $3 AND "location_id" = $4;`,
          [physicalAfter, reservedAfter, item.sku_id, item.location_id],
        );

        const [movement]: Array<{ id: string }> = await queryRunner.query(
          `INSERT INTO "inventory"."inventory_movements" (
             "sku_id", "location_id", "type", "quantity", "reason",
             "actor_user_id", "actor_system", "correlation_id", "idempotency_key",
             "physical_after", "reserved_after"
           ) VALUES ($1, $2, 'OUTBOUND', $3, $4, $5, $6, $7, $8, $9, $10)
           RETURNING "id";`,
          [
            item.sku_id,
            item.location_id,
            -item.quantity,
            `Despacho de reserva ${id}`,
            params.actorId ?? null,
            params.actorSystem ?? null,
            params.correlationId,
            idempotencyKey,
            physicalAfter,
            reservedAfter,
          ],
        );

        const record: FulfilledMovement = {
          skuId: item.sku_id,
          skuCode: item.sku_code,
          locationId: item.location_id,
          locationType: item.location_type,
          quantity: item.quantity,
          movementId: movement.id,
          physicalAfter,
          reservedAfter,
        };
        if (onMovement) {
          await onMovement(queryRunner.manager, record);
        }
        fulfilled.push(record);
      }

      await queryRunner.commitTransaction();
    } catch (error) {
      if (queryRunner.isTransactionActive) {
        await queryRunner.rollbackTransaction();
      }
      throw error;
    } finally {
      await queryRunner.release();
    }

    return { reservationId: id, alreadyFulfilled, items: fulfilled };
  }

  /** Barrido idempotente del worker: expira reservas ACTIVE vencidas en lotes cortos. */
  async expireDueReservations(batchSize: number): Promise<number> {
    const due: Array<{ id: string }> = await this.dataSource.query(
      `SELECT "id" FROM "inventory"."reservations"
       WHERE "status" = 'ACTIVE' AND "expires_at" <= now()
       ORDER BY "expires_at" ASC
       LIMIT $1;`,
      [batchSize],
    );

    let expiredCount = 0;
    for (const { id } of due) {
      const queryRunner = this.dataSource.createQueryRunner();
      await queryRunner.connect();
      await queryRunner.startTransaction();
      try {
        const [locked]: Array<{ status: ReservationStatus }> =
          await queryRunner.query(
            `SELECT "status" FROM "inventory"."reservations" WHERE "id" = $1 FOR UPDATE;`,
            [id],
          );
        if (locked && locked.status === 'ACTIVE') {
          await this.expireLocked(queryRunner, id);
          expiredCount += 1;
        }
        await queryRunner.commitTransaction();
      } catch {
        if (queryRunner.isTransactionActive) {
          await queryRunner.rollbackTransaction();
        }
        // Una reserva del lote falla: seguir con el resto, no abortar el barrido completo.
      } finally {
        await queryRunner.release();
      }
    }
    return expiredCount;
  }

  private async releaseLocked(
    queryRunner: QueryRunner,
    reservationId: string,
  ): Promise<void> {
    await this.releaseReservedForItems(queryRunner, reservationId);
    await queryRunner.query(
      `UPDATE "inventory"."reservations"
       SET "status" = 'RELEASED', "updated_at" = now()
       WHERE "id" = $1;`,
      [reservationId],
    );
  }

  private async expireLocked(
    queryRunner: QueryRunner,
    reservationId: string,
  ): Promise<void> {
    await this.releaseReservedForItems(queryRunner, reservationId);
    await queryRunner.query(
      `UPDATE "inventory"."reservations"
       SET "status" = 'EXPIRED', "updated_at" = now()
       WHERE "id" = $1;`,
      [reservationId],
    );
  }

  /** Libera "reserved" de cada ítem de la reserva (release manual o expiración). */
  private async releaseReservedForItems(
    queryRunner: QueryRunner,
    reservationId: string,
  ): Promise<void> {
    const items: Array<{
      sku_id: string;
      location_id: string;
      quantity: number;
    }> = await queryRunner.query(
      `SELECT "sku_id", "location_id", "quantity"
       FROM "inventory"."reservation_items"
       WHERE "reservation_id" = $1
       ORDER BY "sku_id" ASC;`,
      [reservationId],
    );

    for (const item of items) {
      await queryRunner.query(
        `SELECT 1 FROM "inventory"."inventory_balances"
         WHERE "sku_id" = $1 AND "location_id" = $2
         FOR UPDATE;`,
        [item.sku_id, item.location_id],
      );
      await queryRunner.query(
        `UPDATE "inventory"."inventory_balances"
         SET "reserved" = "reserved" - $1, "updated_at" = now()
         WHERE "sku_id" = $2 AND "location_id" = $3;`,
        [item.quantity, item.sku_id, item.location_id],
      );
    }
  }

  private async loadItems(
    reservationId: string,
  ): Promise<ReservationItemRecord[]> {
    const rows: Array<{
      sku_id: string;
      sku_code: string;
      product_name: string;
      quantity: number;
      location_id: string;
    }> = await this.dataSource.query(
      `SELECT ri."sku_id", s."code" AS sku_code, p."name" AS product_name,
              ri."quantity", ri."location_id"
       FROM "inventory"."reservation_items" ri
       INNER JOIN "catalog"."skus" s ON s."id" = ri."sku_id"
       INNER JOIN "catalog"."products" p ON p."id" = s."product_id"
       WHERE ri."reservation_id" = $1
       ORDER BY s."code" ASC;`,
      [reservationId],
    );
    return rows.map((row) => ({
      skuId: row.sku_id,
      skuCode: row.sku_code,
      productName: row.product_name,
      quantity: row.quantity,
      locationId: row.location_id,
    }));
  }

  private async findByIdempotencyKey(
    idempotencyKey: string,
  ): Promise<ReservationRecord | null> {
    const rows: Array<{ id: string }> = await this.dataSource.query(
      `SELECT "id" FROM "inventory"."reservations" WHERE "idempotency_key" = $1 LIMIT 1;`,
      [idempotencyKey],
    );
    if (!rows[0]) return null;
    return this.getReservation(rows[0].id);
  }

  private async resolveSku(identifier: string): Promise<SkuRow | null> {
    const isUuid = UUID_PATTERN.test(identifier);
    const rows: SkuRow[] = await this.dataSource.query(
      `SELECT s."id" AS sku_id, s."code" AS sku_code, p."name" AS product_name
       FROM "catalog"."skus" s
       INNER JOIN "catalog"."products" p ON p."id" = s."product_id"
       WHERE (${isUuid ? 's."id" = $1' : 's."code" = $1'}) AND s."active" = true
       LIMIT 1;`,
      [identifier.trim()],
    );
    return rows[0] ?? null;
  }

  private toRecord(
    row: ReservationRow,
    items: ReservationItemRecord[],
  ): ReservationRecord {
    return {
      id: row.id,
      status: row.status,
      expiresAt: new Date(row.expires_at),
      cartId: row.cart_id,
      customerId: row.customer_id,
      channel: row.channel,
      items,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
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
