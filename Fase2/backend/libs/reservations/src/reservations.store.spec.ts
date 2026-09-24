import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { DataSource } from 'typeorm';
import { ReservationsStore } from './reservations.store.js';

interface Balance {
  physical: number;
  reserved: number;
  locationType: 'DC' | 'STORE';
}

interface ReservationRow {
  id: string;
  status: string;
  cart_id: string | null;
  customer_id: string;
  channel: string;
  expires_at: Date;
  correlation_id: string;
  idempotency_key: string;
  created_at: Date;
  updated_at: Date;
}

interface ReservationItemRow {
  reservation_id: string;
  sku_id: string;
  location_id: string;
  quantity: number;
}

interface MovementRow {
  id: string;
  sku_id: string;
  location_id: string;
  type: string;
  quantity: number;
  physical_after: number;
  reserved_after: number;
}

const SKU_A = { id: 'sku-a', code: 'SKU-A', productName: 'Producto A' };
const SKU_B = { id: 'sku-b', code: 'SKU-B', productName: 'Producto B' };

/**
 * Postgres en memoria mínimo, suficiente para las consultas literales que
 * emite ReservationsStore. Cada `startTransaction()` toma una foto de las
 * tablas mutables; `rollbackTransaction()` la restaura, para simular
 * atomicidad real sin levantar Postgres.
 */
class FakeDatabase {
  balances = new Map<string, Balance>(); // key `${skuId}|${locationId}`
  reservations = new Map<string, ReservationRow>();
  items = new Map<string, ReservationItemRow[]>(); // key reservationId
  movements = new Map<string, MovementRow>(); // key idempotency_key

  private snapshot?: {
    balances: Map<string, Balance>;
    reservations: Map<string, ReservationRow>;
    items: Map<string, ReservationItemRow[]>;
    movements: Map<string, MovementRow>;
  };

  seedBalance(skuId: string, locationId: string, balance: Balance): void {
    this.balances.set(`${skuId}|${locationId}`, { ...balance });
  }

  private resolveSku(identifier: string): { id: string; code: string; productName: string } | null {
    for (const sku of [SKU_A, SKU_B]) {
      if (sku.id === identifier || sku.code === identifier) return sku;
    }
    return null;
  }

  private balancesForSku(skuId: string): Array<{ location_id: string; physical: number; reserved: number; type: string }> {
    const rows: Array<{ location_id: string; physical: number; reserved: number; type: string }> = [];
    for (const [key, value] of this.balances.entries()) {
      const [sid, locationId] = key.split('|');
      if (sid === skuId) {
        rows.push({ location_id: locationId, physical: value.physical, reserved: value.reserved, type: value.locationType });
      }
    }
    rows.sort((a, b) => a.type.localeCompare(b.type) || a.location_id.localeCompare(b.location_id));
    return rows;
  }

  startTransaction(): void {
    this.snapshot = {
      balances: new Map([...this.balances].map(([k, v]) => [k, { ...v }])),
      reservations: new Map([...this.reservations].map(([k, v]) => [k, { ...v }])),
      items: new Map([...this.items].map(([k, v]) => [k, v.map((i) => ({ ...i }))])),
      movements: new Map([...this.movements].map(([k, v]) => [k, { ...v }])),
    };
  }

  commitTransaction(): void {
    this.snapshot = undefined;
  }

  rollbackTransaction(): void {
    if (!this.snapshot) return;
    this.balances = this.snapshot.balances;
    this.reservations = this.snapshot.reservations;
    this.items = this.snapshot.items;
    this.movements = this.snapshot.movements;
    this.snapshot = undefined;
  }

  query(sql: string, params: unknown[] = []): unknown[] {
    // --- resolución de SKU (catalog.skus) ---
    if (sql.includes('FROM "catalog"."skus" s') && !sql.includes('reservation_items')) {
      const sku = this.resolveSku(params[0] as string);
      return sku ? [{ sku_id: sku.id, sku_code: sku.code, product_name: sku.productName }] : [];
    }

    // --- lock + lectura de balances por SKU (createReservation) ---
    if (sql.includes('FOR UPDATE OF ib')) {
      return this.balancesForSku(params[0] as string);
    }

    // --- incrementar reserved (createReservation) ---
    if (sql.includes('SET "reserved" = "reserved" + $1')) {
      const [quantity, skuId, locationId] = params as [number, string, string];
      const key = `${skuId}|${locationId}`;
      const balance = this.balances.get(key)!;
      balance.reserved += quantity;
      return [];
    }

    // --- decrementar reserved (release/expire) ---
    if (sql.includes('SET "reserved" = "reserved" - $1')) {
      const [quantity, skuId, locationId] = params as [number, string, string];
      const key = `${skuId}|${locationId}`;
      const balance = this.balances.get(key)!;
      balance.reserved -= quantity;
      return [];
    }

    // --- fulfill: lock + lectura de un balance puntual con sus valores ---
    if (sql.includes('SELECT "physical", "reserved" FROM "inventory"."inventory_balances"')) {
      const balance = this.balances.get(`${params[0]}|${params[1]}`);
      return balance ? [{ physical: balance.physical, reserved: balance.reserved }] : [];
    }

    // --- fulfill: bajar physical y reserved a la vez ---
    if (sql.includes('SET "physical" = $1, "reserved" = $2')) {
      const [physical, reserved, skuId, locationId] = params as [number, number, string, string];
      const balance = this.balances.get(`${skuId}|${locationId}`)!;
      balance.physical = physical;
      balance.reserved = reserved;
      return [];
    }

    // --- fulfill: ledger de movimientos (idempotencia por idempotency_key) ---
    if (sql.includes('FROM "inventory"."inventory_movements"')) {
      const movement = this.movements.get(params[0] as string);
      return movement ? [{ ...movement }] : [];
    }
    if (sql.includes('INSERT INTO "inventory"."inventory_movements"')) {
      const [skuId, locationId, quantity, , , , , idempotencyKey, physicalAfter, reservedAfter] = params as [
        string, string, number, string, string | null, string | null, string, string, number, number,
      ];
      const movement: MovementRow = {
        id: randomUUID(),
        sku_id: skuId,
        location_id: locationId,
        type: 'OUTBOUND',
        quantity,
        physical_after: physicalAfter,
        reserved_after: reservedAfter,
      };
      this.movements.set(idempotencyKey, movement);
      return [{ id: movement.id }];
    }

    // --- lock de una fila de balance puntual (releaseReservedForItems) ---
    if (sql.includes('FROM "inventory"."inventory_balances"') && sql.includes('FOR UPDATE') && !sql.includes('JOIN')) {
      return [{}];
    }

    // --- idempotencia: buscar reserva por idempotency_key ---
    if (sql.includes('WHERE "idempotency_key" = $1')) {
      for (const row of this.reservations.values()) {
        if (row.idempotency_key === params[0]) return [{ id: row.id }];
      }
      return [];
    }

    // --- insertar reserva ---
    if (sql.includes('INSERT INTO "inventory"."reservations"')) {
      const [id, cartId, customerId, channel, expiresAt, correlationId, idempotencyKey] = params as [
        string, string | null, string, string, Date, string, string,
      ];
      const now = new Date();
      this.reservations.set(id, {
        id,
        status: 'ACTIVE',
        cart_id: cartId,
        customer_id: customerId,
        channel,
        expires_at: expiresAt,
        correlation_id: correlationId,
        idempotency_key: idempotencyKey,
        created_at: now,
        updated_at: now,
      });
      this.items.set(id, []);
      return [];
    }

    // --- insertar ítem de reserva ---
    if (sql.includes('INSERT INTO "inventory"."reservation_items"')) {
      const [reservationId, skuId, locationId, quantity] = params as [string, string, string, number];
      const list = this.items.get(reservationId) ?? [];
      list.push({ reservation_id: reservationId, sku_id: skuId, location_id: locationId, quantity });
      this.items.set(reservationId, list);
      return [];
    }

    // --- listado paginado (sin filtros, para el caso de prueba de paginación) ---
    if (sql.includes('SELECT COUNT(*) AS total FROM "inventory"."reservations" r')) {
      return [{ total: String(this.reservations.size) }];
    }
    if (sql.includes('SELECT r.* FROM "inventory"."reservations" r')) {
      const [limit, offset] = params as [number, number];
      const all = [...this.reservations.values()].sort(
        (a, b) => b.created_at.getTime() - a.created_at.getTime(),
      );
      return all.slice(offset, offset + limit).map((row) => ({ ...row }));
    }

    // --- SELECT * FROM reservations WHERE id (con o sin FOR UPDATE) ---
    if (sql.includes('SELECT * FROM "inventory"."reservations" WHERE "id" = $1')) {
      const row = this.reservations.get(params[0] as string);
      return row ? [{ ...row }] : [];
    }

    // --- SELECT status FROM reservations WHERE id FOR UPDATE (sweep) ---
    if (sql.includes('SELECT "status" FROM "inventory"."reservations" WHERE "id" = $1 FOR UPDATE')) {
      const row = this.reservations.get(params[0] as string);
      return row ? [{ status: row.status }] : [];
    }

    // --- barrido: reservas ACTIVE vencidas ---
    if (sql.includes('WHERE "status" = \'ACTIVE\' AND "expires_at" <= now()')) {
      const now = Date.now();
      const due = [...this.reservations.values()]
        .filter((r) => r.status === 'ACTIVE' && r.expires_at.getTime() <= now)
        .sort((a, b) => a.expires_at.getTime() - b.expires_at.getTime())
        .slice(0, params[0] as number);
      return due.map((r) => ({ id: r.id }));
    }

    // --- UPDATE status de la reserva ---
    if (sql.includes('UPDATE "inventory"."reservations"') && sql.includes('SET "status"')) {
      const match = sql.match(/SET "status" = '(\w+)'/);
      const [id] = params as [string];
      const row = this.reservations.get(id);
      if (row && match) row.status = match[1];
      return [];
    }

    // --- ítems de una reserva (loadItems / releaseReservedForItems) ---
    if (sql.includes('FROM "inventory"."reservation_items" ri') || sql.includes('FROM "inventory"."reservation_items"\n')) {
      const items = this.items.get(params[0] as string) ?? [];
      if (sql.includes('AS location_type')) {
        return [...items]
          .sort((a, b) => a.sku_id.localeCompare(b.sku_id))
          .map((item) => ({
            sku_id: item.sku_id,
            sku_code: this.resolveSku(item.sku_id)!.code,
            location_id: item.location_id,
            location_type: this.balances.get(`${item.sku_id}|${item.location_id}`)!.locationType,
            quantity: item.quantity,
          }));
      }
      if (sql.includes('INNER JOIN "catalog"."skus"')) {
        return items.map((item) => {
          const sku = this.resolveSku(item.sku_id)!;
          return {
            sku_id: item.sku_id,
            sku_code: sku.code,
            product_name: sku.productName,
            quantity: item.quantity,
            location_id: item.location_id,
          };
        });
      }
      return items.map((item) => ({ sku_id: item.sku_id, location_id: item.location_id, quantity: item.quantity }));
    }

    return [];
  }
}

function buildDataSource(db: FakeDatabase): DataSource {
  const queryRunner = {
    connect: async () => {},
    startTransaction: async () => db.startTransaction(),
    commitTransaction: async () => db.commitTransaction(),
    rollbackTransaction: async () => db.rollbackTransaction(),
    release: async () => {},
    isTransactionActive: true,
    query: async (sql: string, params?: unknown[]) => db.query(sql, params ?? []),
  };
  return {
    query: async (sql: string, params?: unknown[]) => db.query(sql, params ?? []),
    createQueryRunner: () => queryRunner as any,
  } as unknown as DataSource;
}

describe('ReservationsStore', () => {
  let db: FakeDatabase;
  let store: ReservationsStore;

  beforeEach(() => {
    db = new FakeDatabase();
    db.seedBalance(SKU_A.id, 'DC-01', { physical: 10, reserved: 0, locationType: 'DC' });
    db.seedBalance(SKU_B.id, 'DC-01', { physical: 2, reserved: 0, locationType: 'DC' });
    store = new ReservationsStore(buildDataSource(db));
  });

  describe('createReservation', () => {
    it('reserva un ítem disponible e incrementa "reserved" en la ubicación elegida', async () => {
      const record = await store.createReservation({
        customerId: 'cust-1',
        channel: 'WEB',
        cartId: 'cart-1',
        items: [{ skuId: SKU_A.code, quantity: 3 }],
        ttlSeconds: 900,
        idempotencyKey: `idem-${randomUUID()}`,
        correlationId: 'corr-1',
      });

      expect(record.status).toBe('ACTIVE');
      expect(record.items).toEqual([
        expect.objectContaining({ skuId: SKU_A.id, quantity: 3, locationId: 'DC-01' }),
      ]);
      expect(db.balances.get(`${SKU_A.id}|DC-01`)!.reserved).toBe(3);
    });

    it('rechaza con INSUFFICIENT_STOCK y no deja reserva parcial si un ítem no alcanza', async () => {
      await expect(
        store.createReservation({
          customerId: 'cust-1',
          channel: 'WEB',
          cartId: 'cart-1',
          items: [
            { skuId: SKU_A.code, quantity: 3 }, // alcanza
            { skuId: SKU_B.code, quantity: 5 }, // no alcanza (physical=2)
          ],
          ttlSeconds: 900,
          idempotencyKey: `idem-${randomUUID()}`,
          correlationId: 'corr-1',
        }),
      ).rejects.toThrow(/INSUFFICIENT_STOCK/);

      // Rollback total: el ítem que sí alcanzaba no quedó reservado.
      expect(db.balances.get(`${SKU_A.id}|DC-01`)!.reserved).toBe(0);
      expect(db.balances.get(`${SKU_B.id}|DC-01`)!.reserved).toBe(0);
      expect(db.reservations.size).toBe(0);
    });

    it('es idempotente: reenviar la misma Idempotency-Key devuelve la misma reserva sin reservar dos veces', async () => {
      const key = `idem-${randomUUID()}`;
      const first = await store.createReservation({
        customerId: 'cust-1',
        channel: 'WEB',
        cartId: 'cart-1',
        items: [{ skuId: SKU_A.code, quantity: 3 }],
        ttlSeconds: 900,
        idempotencyKey: key,
        correlationId: 'corr-1',
      });

      const second = await store.createReservation({
        customerId: 'cust-1',
        channel: 'WEB',
        cartId: 'cart-1',
        items: [{ skuId: SKU_A.code, quantity: 3 }],
        ttlSeconds: 900,
        idempotencyKey: key,
        correlationId: 'corr-1',
      });

      expect(second.id).toBe(first.id);
      expect(db.balances.get(`${SKU_A.id}|DC-01`)!.reserved).toBe(3);
    });
  });

  describe('consumeReservation', () => {
    it('es idempotente: consumir dos veces no cambia el resultado ni el stock', async () => {
      const reservation = await store.createReservation({
        customerId: 'cust-1',
        channel: 'WEB',
        cartId: null,
        items: [{ skuId: SKU_A.code, quantity: 2 }],
        ttlSeconds: 900,
        idempotencyKey: `idem-${randomUUID()}`,
        correlationId: 'corr-1',
      });

      const first = await store.consumeReservation(reservation.id);
      const second = await store.consumeReservation(reservation.id);

      expect(first.status).toBe('CONSUMED');
      expect(second.status).toBe('CONSUMED');
      // consume() nunca toca "reserved": la unidad ya se vendió, sigue reservada.
      expect(db.balances.get(`${SKU_A.id}|DC-01`)!.reserved).toBe(2);
    });

    it('si ya expiró, la marca EXPIRED, libera el stock y lanza RESERVATION_EXPIRED', async () => {
      const reservation = await store.createReservation({
        customerId: 'cust-1',
        channel: 'WEB',
        cartId: null,
        items: [{ skuId: SKU_A.code, quantity: 2 }],
        ttlSeconds: -1, // ya vencida al crearla
        idempotencyKey: `idem-${randomUUID()}`,
        correlationId: 'corr-1',
      });

      await expect(store.consumeReservation(reservation.id)).rejects.toThrow(
        /RESERVATION_EXPIRED/,
      );

      expect(db.reservations.get(reservation.id)!.status).toBe('EXPIRED');
      expect(db.balances.get(`${SKU_A.id}|DC-01`)!.reserved).toBe(0);
    });

    it('lanza NotFoundException si la reserva no existe', async () => {
      await expect(store.consumeReservation(randomUUID())).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('releaseReservation', () => {
    it('libera el stock reservado y es idempotente ante una segunda liberación', async () => {
      const reservation = await store.createReservation({
        customerId: 'cust-1',
        channel: 'WEB',
        cartId: null,
        items: [{ skuId: SKU_A.code, quantity: 4 }],
        ttlSeconds: 900,
        idempotencyKey: `idem-${randomUUID()}`,
        correlationId: 'corr-1',
      });

      const first = await store.releaseReservation(reservation.id);
      expect(first.status).toBe('RELEASED');
      expect(db.balances.get(`${SKU_A.id}|DC-01`)!.reserved).toBe(0);

      const second = await store.releaseReservation(reservation.id);
      expect(second.status).toBe('RELEASED');
      // Segunda liberación no vuelve a restar del stock (no queda negativo).
      expect(db.balances.get(`${SKU_A.id}|DC-01`)!.reserved).toBe(0);
    });

    it('rechaza liberar una reserva ya consumida', async () => {
      const reservation = await store.createReservation({
        customerId: 'cust-1',
        channel: 'WEB',
        cartId: null,
        items: [{ skuId: SKU_A.code, quantity: 1 }],
        ttlSeconds: 900,
        idempotencyKey: `idem-${randomUUID()}`,
        correlationId: 'corr-1',
      });
      await store.consumeReservation(reservation.id);

      await expect(store.releaseReservation(reservation.id)).rejects.toThrow(
        ConflictException,
      );
    });
  });

  describe('fulfillReservation', () => {
    const actor = { actorId: 'ops-1', correlationId: 'corr-fulfill' };

    async function consumedReservation(items: Array<{ skuId: string; quantity: number }>) {
      const reservation = await store.createReservation({
        customerId: 'cust-1',
        channel: 'WEB',
        cartId: null,
        items,
        ttlSeconds: 900,
        idempotencyKey: `idem-${randomUUID()}`,
        correlationId: 'corr-1',
      });
      await store.consumeReservation(reservation.id);
      return reservation;
    }

    it('baja physical y reserved a la vez (OUTBOUND real) en la ubicación de la reserva', async () => {
      const reservation = await consumedReservation([
        { skuId: SKU_A.code, quantity: 3 },
        { skuId: SKU_B.code, quantity: 2 },
      ]);

      const result = await store.fulfillReservation(reservation.id, actor);

      expect(result.alreadyFulfilled).toBe(false);
      expect(result.items).toHaveLength(2);
      expect(db.balances.get(`${SKU_A.id}|DC-01`)).toMatchObject({ physical: 7, reserved: 0 });
      expect(db.balances.get(`${SKU_B.id}|DC-01`)).toMatchObject({ physical: 0, reserved: 0 });
      const quantities = [...db.movements.values()].map((m) => m.quantity).sort((a, b) => a - b);
      expect(quantities).toEqual([-3, -2]);
    });

    it('es idempotente: despachar dos veces no descuenta dos veces', async () => {
      const reservation = await consumedReservation([{ skuId: SKU_A.code, quantity: 4 }]);

      const first = await store.fulfillReservation(reservation.id, actor);
      const second = await store.fulfillReservation(reservation.id, actor);

      expect(first.alreadyFulfilled).toBe(false);
      expect(second.alreadyFulfilled).toBe(true);
      expect(second.items[0].movementId).toBe(first.items[0].movementId);
      expect(db.balances.get(`${SKU_A.id}|DC-01`)).toMatchObject({ physical: 6, reserved: 0 });
      expect(db.movements.size).toBe(1);
    });

    it('invoca onMovement dentro de la transacción por cada ítem despachado', async () => {
      const reservation = await consumedReservation([{ skuId: SKU_A.code, quantity: 1 }]);
      const seen: string[] = [];

      await store.fulfillReservation(reservation.id, actor, async (_manager, movement) => {
        seen.push(`${movement.skuCode}@${movement.locationId}:${movement.locationType}`);
      });

      expect(seen).toEqual(['SKU-A@DC-01:DC']);
    });

    it('si onMovement falla, revierte todo (ni stock ni movimiento quedan aplicados)', async () => {
      const reservation = await consumedReservation([{ skuId: SKU_A.code, quantity: 2 }]);

      await expect(
        store.fulfillReservation(reservation.id, actor, async () => {
          throw new Error('outbox caído');
        }),
      ).rejects.toThrow('outbox caído');

      expect(db.balances.get(`${SKU_A.id}|DC-01`)).toMatchObject({ physical: 10, reserved: 2 });
      expect(db.movements.size).toBe(0);
    });

    it('rechaza con RESERVATION_NOT_CONSUMED una reserva ACTIVE y no toca el stock', async () => {
      const reservation = await store.createReservation({
        customerId: 'cust-1',
        channel: 'WEB',
        cartId: null,
        items: [{ skuId: SKU_A.code, quantity: 1 }],
        ttlSeconds: 900,
        idempotencyKey: `idem-${randomUUID()}`,
        correlationId: 'corr-1',
      });

      await expect(store.fulfillReservation(reservation.id, actor)).rejects.toThrow(
        /RESERVATION_NOT_CONSUMED/,
      );
      expect(db.balances.get(`${SKU_A.id}|DC-01`)).toMatchObject({ physical: 10, reserved: 1 });
    });

    it('acepta un actor de sistema (worker de despacho) en lugar de un usuario', async () => {
      const reservation = await consumedReservation([{ skuId: SKU_A.code, quantity: 1 }]);

      const result = await store.fulfillReservation(reservation.id, {
        actorSystem: 'worker:shipment-dispatch',
        correlationId: 'corr-dispatch',
      });

      expect(result.alreadyFulfilled).toBe(false);
      expect(db.balances.get(`${SKU_A.id}|DC-01`)).toMatchObject({ physical: 9, reserved: 0 });
    });

    it('rechaza despachar sin ningún actor (ni usuario ni sistema)', async () => {
      const reservation = await consumedReservation([{ skuId: SKU_A.code, quantity: 1 }]);

      await expect(
        store.fulfillReservation(reservation.id, { correlationId: 'corr-x' }),
      ).rejects.toThrow(BadRequestException);
      expect(db.balances.get(`${SKU_A.id}|DC-01`)).toMatchObject({ physical: 10, reserved: 1 });
    });

    it('lanza NotFoundException si la reserva no existe', async () => {
      await expect(store.fulfillReservation(randomUUID(), actor)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('listReservations', () => {
    it('usa page=1/limit=20 por defecto cuando no se envían (regresión: NaN en LIMIT/OFFSET)', async () => {
      await store.createReservation({
        customerId: 'cust-1',
        channel: 'WEB',
        cartId: null,
        items: [{ skuId: SKU_A.code, quantity: 1 }],
        ttlSeconds: 900,
        idempotencyKey: `idem-${randomUUID()}`,
        correlationId: 'corr-1',
      });

      const result = await store.listReservations({
        page: undefined as unknown as number,
        limit: undefined as unknown as number,
      });

      expect(result.meta.page).toBe(1);
      expect(result.meta.limit).toBe(20);
      expect(result.data).toHaveLength(1);
    });
  });

  describe('expireDueReservations', () => {
    it('expira solo las reservas ACTIVE vencidas y libera su stock', async () => {
      const expired = await store.createReservation({
        customerId: 'cust-1',
        channel: 'WEB',
        cartId: null,
        items: [{ skuId: SKU_A.code, quantity: 2 }],
        ttlSeconds: -1,
        idempotencyKey: `idem-${randomUUID()}`,
        correlationId: 'corr-1',
      });
      const stillActive = await store.createReservation({
        customerId: 'cust-1',
        channel: 'WEB',
        cartId: null,
        items: [{ skuId: SKU_B.code, quantity: 1 }],
        ttlSeconds: 900,
        idempotencyKey: `idem-${randomUUID()}`,
        correlationId: 'corr-1',
      });

      const count = await store.expireDueReservations(10);

      expect(count).toBe(1);
      expect(db.reservations.get(expired.id)!.status).toBe('EXPIRED');
      expect(db.reservations.get(stillActive.id)!.status).toBe('ACTIVE');
      expect(db.balances.get(`${SKU_A.id}|DC-01`)!.reserved).toBe(0);
      expect(db.balances.get(`${SKU_B.id}|DC-01`)!.reserved).toBe(1);
    });

    it('reinicio del worker: una reserva vencida pendiente se expira igual en el siguiente barrido', async () => {
      const reservation = await store.createReservation({
        customerId: 'cust-1',
        channel: 'WEB',
        cartId: null,
        items: [{ skuId: SKU_A.code, quantity: 1 }],
        ttlSeconds: -1,
        idempotencyKey: `idem-${randomUUID()}`,
        correlationId: 'corr-1',
      });

      // Simula que el worker no corrió a tiempo: dos barridos consecutivos
      // (como tras un reinicio) no deben doblar el ajuste de stock.
      const firstSweep = await store.expireDueReservations(10);
      const secondSweep = await store.expireDueReservations(10);

      expect(firstSweep).toBe(1);
      expect(secondSweep).toBe(0);
      expect(db.balances.get(`${SKU_A.id}|DC-01`)!.reserved).toBe(0);
      expect(db.reservations.get(reservation.id)!.status).toBe('EXPIRED');
    });
  });
});
