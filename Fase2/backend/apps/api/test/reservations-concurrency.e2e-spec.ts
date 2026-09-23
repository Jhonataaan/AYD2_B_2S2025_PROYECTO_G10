import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabaseOptions } from '@sgo/database';
import { ReservationsStore } from '@sgo/reservations';

/**
 * Concurrencia real de reservas de inventario (SGO2-9) contra PostgreSQL real,
 * mismo espíritu que payment-reconciliation.e2e-spec.ts pero para
 * ReservationsStore. Solo corre en el servicio `backend-tests` de compose.
 */
const reservationsDescribe =
  process.env.RUN_RESERVATIONS_POSTGRES_E2E === 'true' ? describe : describe.skip;

reservationsDescribe(
  'Reservas de inventario con locking y expiración sobre PostgreSQL real',
  () => {
    let dataSource: DataSource;
    let store: ReservationsStore;
    const customerId = randomUUID();
    const categoryId = randomUUID();
    const productId = randomUUID();
    const skuLimitedId = randomUUID();
    const skuLimitedCode = `SKU-LIMITED-${skuLimitedId.slice(0, 8)}`;
    const skuAvailableId = randomUUID();
    const skuAvailableCode = `SKU-AVAILABLE-${skuAvailableId.slice(0, 8)}`;
    const skuOutOfStockId = randomUUID();
    const skuOutOfStockCode = `SKU-OOS-${skuOutOfStockId.slice(0, 8)}`;
    const LOCATION_ID = 'DC-01';

    beforeAll(async () => {
      if (
        process.env.DB_HOST !== 'postgres-outbox-test' ||
        process.env.DB_NAME !== 'sgo_outbox_test' ||
        process.env.DB_USER !== 'sgo_test'
      ) {
        throw new Error(
          'Se rechazan las pruebas de reservas sin la base dedicada postgres-outbox-test.',
        );
      }

      dataSource = new DataSource({
        ...createDatabaseOptions({
          ...process.env,
          DATABASE_URL: undefined,
          DB_HOST: 'postgres-outbox-test',
          DB_PORT: '5432',
          DB_USER: 'sgo_test',
          DB_PASSWORD: 'outbox_test_only',
          DB_NAME: 'sgo_outbox_test',
          DB_SSL: 'false',
        }),
        entities: [],
      });
      await dataSource.initialize();
      await dataSource.runMigrations({ transaction: 'all' });

      store = new ReservationsStore(dataSource);

      await dataSource.query(
        `INSERT INTO "identity"."users" ("id", "email", "password_hash", "full_name", "channel")
         VALUES ($1, $2, 'no-usado', 'Cliente Reservas E2E', 'WEB')`,
        [customerId, `reservas-${customerId}@example.com`],
      );
      await dataSource.query(
        `INSERT INTO "catalog"."categories" ("id", "name", "slug")
         VALUES ($1, 'Categoría Reservas E2E', $2)`,
        [categoryId, `categoria-reservas-e2e-${categoryId.slice(0, 8)}`],
      );
      await dataSource.query(
        `INSERT INTO "catalog"."products" ("id", "category_id", "name", "slug", "description")
         VALUES ($1, $2, 'Producto Reservas E2E', $3, 'Producto de prueba E2E')`,
        [productId, categoryId, `producto-reservas-e2e-${productId.slice(0, 8)}`],
      );
      await dataSource.query(
        `INSERT INTO "catalog"."skus" ("id", "product_id", "code", "name")
         VALUES
           ($1, $2, $3, 'SKU con stock limitado'),
           ($4, $2, $5, 'SKU con stock disponible'),
           ($6, $2, $7, 'SKU sin stock')`,
        [
          skuLimitedId,
          productId,
          skuLimitedCode,
          skuAvailableId,
          skuAvailableCode,
          skuOutOfStockId,
          skuOutOfStockCode,
        ],
      );
      await dataSource.query(
        `INSERT INTO "inventory"."inventory_balances" ("sku_id", "location_id", "physical", "reserved")
         VALUES ($1, $4, 10, 0), ($2, $4, 50, 0), ($3, $4, 0, 0)`,
        [skuLimitedId, skuAvailableId, skuOutOfStockId, LOCATION_ID],
      );
    }, 60_000);

    afterAll(async () => {
      if (dataSource?.isInitialized) {
        await dataSource.query(
          `DELETE FROM "inventory"."reservation_items" WHERE "sku_id" IN ($1, $2, $3)`,
          [skuLimitedId, skuAvailableId, skuOutOfStockId],
        );
        await dataSource.query(
          `DELETE FROM "inventory"."reservations" WHERE "customer_id" = $1`,
          [customerId],
        );
        await dataSource.query(
          `DELETE FROM "inventory"."inventory_balances" WHERE "sku_id" IN ($1, $2, $3)`,
          [skuLimitedId, skuAvailableId, skuOutOfStockId],
        );
        await dataSource.query(`DELETE FROM "catalog"."skus" WHERE "product_id" = $1`, [
          productId,
        ]);
        await dataSource.query(`DELETE FROM "catalog"."products" WHERE "id" = $1`, [
          productId,
        ]);
        await dataSource.query(`DELETE FROM "catalog"."categories" WHERE "id" = $1`, [
          categoryId,
        ]);
        await dataSource.query(`DELETE FROM "identity"."users" WHERE "id" = $1`, [
          customerId,
        ]);
        await dataSource.destroy();
      }
    });

    const balanceOf = async (skuId: string) => {
      const [row] = await dataSource.query(
        `SELECT "physical", "reserved" FROM "inventory"."inventory_balances"
         WHERE "sku_id" = $1 AND "location_id" = $2;`,
        [skuId, LOCATION_ID],
      );
      return row as { physical: number; reserved: number };
    };

    it('100 clientes compitiendo por 10 unidades: exactamente 10 reservas exitosas, cero sobreventa', async () => {
      const attempts = Array.from({ length: 100 }, () =>
        store.createReservation({
          customerId,
          channel: 'WEB',
          cartId: null,
          items: [{ skuId: skuLimitedCode, quantity: 1 }],
          ttlSeconds: 900,
          idempotencyKey: `reservation-e2e-${randomUUID()}`,
          correlationId: randomUUID(),
        }),
      );

      const results = await Promise.allSettled(attempts);
      const succeeded = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r) => r.status === 'rejected');

      expect(succeeded.length).toBe(10);
      expect(rejected.length).toBe(90);
      for (const failure of rejected as PromiseRejectedResult[]) {
        expect(String(failure.reason)).toMatch(/INSUFFICIENT_STOCK/);
      }

      const balance = await balanceOf(skuLimitedId);
      expect(balance.physical).toBe(10);
      expect(balance.reserved).toBe(10);
    }, 30_000);

    it('reserva multi-ítem: si un SKU no alcanza, hace rollback total (no deja reserva parcial)', async () => {
      const before = await balanceOf(skuAvailableId);

      await expect(
        store.createReservation({
          customerId,
          channel: 'WEB',
          cartId: null,
          items: [
            { skuId: skuAvailableCode, quantity: 5 }, // alcanza
            { skuId: skuOutOfStockCode, quantity: 1 }, // no alcanza (physical=0)
          ],
          ttlSeconds: 900,
          idempotencyKey: `reservation-e2e-${randomUUID()}`,
          correlationId: randomUUID(),
        }),
      ).rejects.toThrow(/INSUFFICIENT_STOCK/);

      const after = await balanceOf(skuAvailableId);
      expect(after.reserved).toBe(before.reserved);
    });

    it('carrera entre consumir y vencer al mismo tiempo: nunca se ajusta el stock dos veces', async () => {
      const reservation = await store.createReservation({
        customerId,
        channel: 'WEB',
        cartId: null,
        items: [{ skuId: skuAvailableCode, quantity: 2 }],
        ttlSeconds: 1,
        idempotencyKey: `reservation-e2e-${randomUUID()}`,
        correlationId: randomUUID(),
      });

      await new Promise((resolve) => setTimeout(resolve, 1_100));

      const before = await balanceOf(skuAvailableId);

      const [consumeResult, sweepResult] = await Promise.allSettled([
        store.consumeReservation(reservation.id),
        store.expireDueReservations(50),
      ]);

      // consumeReservation SIEMPRE debe rechazar: la reserva ya venció.
      expect(consumeResult.status).toBe('rejected');
      if (consumeResult.status === 'rejected') {
        expect(String(consumeResult.reason)).toMatch(/RESERVATION_EXPIRED/);
      }

      const [finalRow] = await dataSource.query(
        `SELECT "status" FROM "inventory"."reservations" WHERE "id" = $1;`,
        [reservation.id],
      );
      expect(finalRow.status).toBe('EXPIRED');

      const after = await balanceOf(skuAvailableId);
      // El ajuste de "reserved" ocurrió UNA sola vez, sin importar quién ganó la carrera.
      expect(after.reserved).toBe(before.reserved - 2);
    }, 15_000);

    it('reinicio del worker: dos barridos consecutivos sobre la misma reserva vencida no ajustan el stock dos veces', async () => {
      const reservation = await store.createReservation({
        customerId,
        channel: 'WEB',
        cartId: null,
        items: [{ skuId: skuAvailableCode, quantity: 3 }],
        ttlSeconds: 1,
        idempotencyKey: `reservation-e2e-${randomUUID()}`,
        correlationId: randomUUID(),
      });

      await new Promise((resolve) => setTimeout(resolve, 1_100));

      const before = await balanceOf(skuAvailableId);
      const firstSweep = await store.expireDueReservations(50);
      const secondSweep = await store.expireDueReservations(50);
      const after = await balanceOf(skuAvailableId);

      expect(firstSweep).toBeGreaterThanOrEqual(1);
      expect(secondSweep).toBe(0);
      expect(after.reserved).toBe(before.reserved - 3);
    }, 15_000);
  },
);
