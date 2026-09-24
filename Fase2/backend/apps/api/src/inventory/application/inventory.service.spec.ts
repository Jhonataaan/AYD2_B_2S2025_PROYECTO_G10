import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DataSource } from 'typeorm';
import type { CreateInventoryMovementDto } from '@sgo/contracts';
import type { OutboxService } from '@sgo/outbox';
import type { PosDeliveryStore } from '@sgo/pos-integration';
import { InventoryService } from './inventory.service.js';

const LOCATION_ROW = {
  id: 'STORE-01',
  name: 'Tienda 01',
  type: 'STORE',
  active: true,
};

const SKU_ROW = {
  sku_id: 'sku-1',
  sku_code: 'SKU-1',
  sku_attributes: {},
  product_id: 'prod-1',
  product_name: 'Producto Uno',
  price_amount: '100.00',
  price_currency: 'GTQ',
};

const CONTEXT = { correlationId: 'corr-1', idempotencyKey: 'idem-key-12345' };

function isLocationQuery(sql: string): boolean {
  return sql.includes('FROM "inventory"."locations"') && sql.includes('WHERE "id" = $1');
}

function isSkuQuery(sql: string): boolean {
  return sql.includes('FROM "catalog"."skus" s') && sql.includes('INNER JOIN "catalog"."products" p');
}

function isIdempotencyLookup(sql: string): boolean {
  return sql.includes('FROM "inventory"."inventory_movements" m') && sql.includes('idempotency_key');
}

describe('InventoryService', () => {
  let service: InventoryService;
  let mockQueryRunner: {
    connect: ReturnType<typeof vi.fn>;
    startTransaction: ReturnType<typeof vi.fn>;
    commitTransaction: ReturnType<typeof vi.fn>;
    rollbackTransaction: ReturnType<typeof vi.fn>;
    release: ReturnType<typeof vi.fn>;
    query: ReturnType<typeof vi.fn>;
    isTransactionActive: boolean;
  };
  let mockDataSource: {
    query: ReturnType<typeof vi.fn>;
    createQueryRunner: ReturnType<typeof vi.fn>;
  };
  let mockOutboxService: { enqueue: ReturnType<typeof vi.fn> };
  let mockPosDeliveryStore: { createDeliveryRecord: ReturnType<typeof vi.fn> };
  let existingMovement: Record<string, unknown> | null;
  let balanceState: { physical: number; reserved: number };

  beforeEach(() => {
    existingMovement = null;
    balanceState = { physical: 10, reserved: 0 };

    mockQueryRunner = {
      connect: vi.fn().mockResolvedValue(undefined),
      startTransaction: vi.fn().mockResolvedValue(undefined),
      commitTransaction: vi.fn().mockResolvedValue(undefined),
      rollbackTransaction: vi.fn().mockImplementation(function (this: any) {
        mockQueryRunner.isTransactionActive = false;
        return Promise.resolve();
      }),
      release: vi.fn().mockResolvedValue(undefined),
      isTransactionActive: true,
      query: vi.fn().mockImplementation((sql: string) => {
        if (sql.includes('INSERT INTO "inventory"."inventory_balances"')) {
          return Promise.resolve([]);
        }
        if (sql.includes('SELECT "physical", "reserved"') && sql.includes('FOR UPDATE')) {
          return Promise.resolve([{ ...balanceState }]);
        }
        if (sql.includes('UPDATE "inventory"."inventory_balances"')) {
          return Promise.resolve([]);
        }
        if (sql.includes('INSERT INTO "inventory"."inventory_movements"')) {
          return Promise.resolve([
            {
              id: 'move-1',
              sku_id: SKU_ROW.sku_id,
              location_id: LOCATION_ROW.id,
              type: 'INBOUND',
              quantity: 5,
              reason: 'Reabastecimiento',
              actor_user_id: 'user-1',
              correlation_id: CONTEXT.correlationId,
              idempotency_key: CONTEXT.idempotencyKey,
              physical_after: 15,
              reserved_after: 0,
              created_at: new Date().toISOString(),
            },
          ]);
        }
        return Promise.resolve([]);
      }),
    };

    mockDataSource = {
      createQueryRunner: vi.fn().mockReturnValue(mockQueryRunner),
      query: vi.fn().mockImplementation((sql: string, params?: unknown[]) => {
        if (isLocationQuery(sql)) {
          return Promise.resolve(
            params?.[0] === LOCATION_ROW.id ? [LOCATION_ROW] : [],
          );
        }
        if (isSkuQuery(sql)) {
          return Promise.resolve(
            params?.[0] === SKU_ROW.sku_id || params?.[0] === SKU_ROW.sku_code
              ? [SKU_ROW]
              : [],
          );
        }
        if (isIdempotencyLookup(sql)) {
          return Promise.resolve(
            existingMovement ? [{ ...existingMovement, sku_code: SKU_ROW.sku_code }] : [],
          );
        }
        if (sql.includes('SELECT COUNT(*) AS total')) {
          return Promise.resolve([{ total: '0' }]);
        }
        return Promise.resolve([]);
      }),
    };

    mockOutboxService = {
      enqueue: vi.fn().mockResolvedValue('outbox-job-1'),
    };
    mockPosDeliveryStore = {
      createDeliveryRecord: vi.fn().mockResolvedValue(undefined),
    };

    service = new InventoryService(
      mockDataSource as unknown as DataSource,
      mockOutboxService as unknown as OutboxService,
      mockPosDeliveryStore as unknown as PosDeliveryStore,
    );
  });

  function movementDto(
    overrides: Partial<CreateInventoryMovementDto> = {},
  ): CreateInventoryMovementDto {
    return {
      skuId: SKU_ROW.sku_id,
      locationId: LOCATION_ROW.id,
      type: 'INBOUND',
      quantity: 5,
      reason: 'Reabastecimiento',
      ...overrides,
    } as CreateInventoryMovementDto;
  }

  describe('createMovement', () => {
    it('registra un INBOUND y confirma la transacción', async () => {
      const result = await service.createMovement(
        movementDto(),
        'user-1',
        CONTEXT,
      );

      expect(result).toMatchObject({
        skuId: SKU_ROW.sku_id,
        locationId: LOCATION_ROW.id,
        type: 'INBOUND',
        physicalAfter: 15,
        availableAfter: 15,
      });
      expect(mockQueryRunner.commitTransaction).toHaveBeenCalled();
      expect(mockQueryRunner.rollbackTransaction).not.toHaveBeenCalled();
    });

    it('publica un evento POS cuando el movimiento es en una tienda (STORE-XX)', async () => {
      await service.createMovement(movementDto(), 'user-1', CONTEXT);

      expect(mockOutboxService.enqueue).toHaveBeenCalledWith(
        undefined,
        expect.objectContaining({
          jobType: 'pos.inventory-event.v1',
          aggregateType: 'POS_DELIVERY',
          deduplicationKey: expect.stringContaining('pos-delivery:'),
          payload: expect.objectContaining({
            storeId: LOCATION_ROW.id,
            skuCode: SKU_ROW.sku_code,
            movementType: 'INBOUND',
          }),
        }),
      );
      expect(mockPosDeliveryStore.createDeliveryRecord).toHaveBeenCalledWith(
        undefined,
        expect.objectContaining({
          storeId: LOCATION_ROW.id,
          skuId: SKU_ROW.sku_id,
          outboxJobId: 'outbox-job-1',
        }),
      );
    });

    it('no publica ningún evento POS cuando el movimiento es en un centro de distribución (DC-XX)', async () => {
      const dcLocation = { id: 'DC-01', name: 'CD Norte', type: 'DC', active: true };
      mockDataSource.query.mockImplementation((sql: string, params?: unknown[]) => {
        if (isLocationQuery(sql)) {
          return Promise.resolve(params?.[0] === dcLocation.id ? [dcLocation] : []);
        }
        if (isSkuQuery(sql)) {
          return Promise.resolve(
            params?.[0] === SKU_ROW.sku_id || params?.[0] === SKU_ROW.sku_code
              ? [SKU_ROW]
              : [],
          );
        }
        if (isIdempotencyLookup(sql)) return Promise.resolve([]);
        return Promise.resolve([]);
      });

      await service.createMovement(
        movementDto({ locationId: dcLocation.id }),
        'user-1',
        CONTEXT,
      );

      expect(mockOutboxService.enqueue).not.toHaveBeenCalled();
      expect(mockPosDeliveryStore.createDeliveryRecord).not.toHaveBeenCalled();
    });

    it('exige Idempotency-Key', async () => {
      await expect(
        service.createMovement(movementDto(), 'user-1', {
          correlationId: 'c-1',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('rechaza una ubicación inexistente', async () => {
      await expect(
        service.createMovement(
          movementDto({ locationId: 'STORE-99' }),
          'user-1',
          CONTEXT,
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('rechaza un SKU inexistente', async () => {
      await expect(
        service.createMovement(
          movementDto({ skuId: 'no-existe' }),
          'user-1',
          CONTEXT,
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('rechaza OUTBOUND con cantidad no positiva', async () => {
      await expect(
        service.createMovement(
          movementDto({ type: 'OUTBOUND', quantity: 0 }),
          'user-1',
          CONTEXT,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rechaza ADJUSTMENT con cantidad 0', async () => {
      await expect(
        service.createMovement(
          movementDto({ type: 'ADJUSTMENT', quantity: 0 }),
          'user-1',
          CONTEXT,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rechaza OUTBOUND que dejaría el físico negativo (INSUFFICIENT_PHYSICAL_STOCK) y hace rollback', async () => {
      balanceState = { physical: 3, reserved: 0 };

      await expect(
        service.createMovement(
          movementDto({ type: 'OUTBOUND', quantity: 5 }),
          'user-1',
          CONTEXT,
        ),
      ).rejects.toThrow(ConflictException);

      expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalled();
      expect(mockQueryRunner.commitTransaction).not.toHaveBeenCalled();
    });

    it('rechaza un movimiento que dejaría el físico por debajo de lo reservado', async () => {
      balanceState = { physical: 10, reserved: 8 };

      await expect(
        service.createMovement(
          movementDto({ type: 'OUTBOUND', quantity: 5 }),
          'user-1',
          CONTEXT,
        ),
      ).rejects.toThrow(ConflictException);
    });

    it('es idempotente: reenviar la misma Idempotency-Key devuelve el movimiento existente sin reabrir transacción', async () => {
      existingMovement = {
        id: 'move-existing',
        sku_id: SKU_ROW.sku_id,
        location_id: LOCATION_ROW.id,
        type: 'INBOUND',
        quantity: 5,
        reason: 'Reabastecimiento',
        actor_user_id: 'user-1',
        correlation_id: CONTEXT.correlationId,
        idempotency_key: CONTEXT.idempotencyKey,
        physical_after: 15,
        reserved_after: 0,
        created_at: new Date().toISOString(),
      };

      const result = await service.createMovement(
        movementDto(),
        'user-1',
        CONTEXT,
      );

      expect(result.id).toBe('move-existing');
      expect(mockDataSource.createQueryRunner).not.toHaveBeenCalled();
    });

    it('ante una carrera de inserción duplicada (23505) devuelve el registro ganador en vez de fallar', async () => {
      mockQueryRunner.query = vi.fn().mockImplementation((sql: string) => {
        if (sql.includes('INSERT INTO "inventory"."inventory_balances"')) {
          return Promise.resolve([]);
        }
        if (sql.includes('SELECT "physical", "reserved"')) {
          return Promise.resolve([{ ...balanceState }]);
        }
        if (sql.includes('UPDATE "inventory"."inventory_balances"')) {
          return Promise.resolve([]);
        }
        if (sql.includes('INSERT INTO "inventory"."inventory_movements"')) {
          const error = new Error('duplicate key value violates unique constraint') as Error & {
            code: string;
          };
          error.code = '23505';
          return Promise.reject(error);
        }
        return Promise.resolve([]);
      });

      // La primera consulta de idempotencia (antes de abrir la transacción)
      // no encuentra nada; solo después del rollback, cuando se reconsulta,
      // aparece la fila que dejó la transacción concurrente ganadora.
      let idempotencyLookupCalls = 0;
      mockDataSource.query.mockImplementation((sql: string) => {
        if (isLocationQuery(sql)) return Promise.resolve([LOCATION_ROW]);
        if (isSkuQuery(sql)) return Promise.resolve([SKU_ROW]);
        if (isIdempotencyLookup(sql)) {
          idempotencyLookupCalls += 1;
          if (idempotencyLookupCalls === 1) return Promise.resolve([]);
          return Promise.resolve([
            {
              id: 'move-winner',
              sku_id: SKU_ROW.sku_id,
              sku_code: SKU_ROW.sku_code,
              location_id: LOCATION_ROW.id,
              type: 'INBOUND',
              quantity: 5,
              reason: 'Reabastecimiento',
              actor_user_id: 'user-1',
              correlation_id: CONTEXT.correlationId,
              idempotency_key: CONTEXT.idempotencyKey,
              physical_after: 15,
              reserved_after: 0,
              created_at: new Date().toISOString(),
            },
          ]);
        }
        return Promise.resolve([]);
      });

      const result = await service.createMovement(
        movementDto(),
        'user-1',
        CONTEXT,
      );

      expect(result.id).toBe('move-winner');
      expect(mockQueryRunner.rollbackTransaction).toHaveBeenCalledTimes(1);
    });
  });

  describe('getSkuAvailability', () => {
    it('lanza NotFoundException si el SKU no existe', async () => {
      await expect(service.getSkuAvailability('no-existe')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('agrega totales a partir de las ubicaciones activas', async () => {
      mockDataSource.query.mockImplementation((sql: string) => {
        if (isSkuQuery(sql)) return Promise.resolve([SKU_ROW]);
        if (sql.includes('FROM "inventory"."locations" l')) {
          return Promise.resolve([
            { location_id: 'STORE-01', location_name: 'Tienda 01', location_type: 'STORE', physical: 5, reserved: 1, updated_at: new Date().toISOString() },
            { location_id: 'DC-01', location_name: 'CD Norte', location_type: 'DC', physical: 20, reserved: 0, updated_at: new Date().toISOString() },
          ]);
        }
        return Promise.resolve([]);
      });

      const result = await service.getSkuAvailability(SKU_ROW.sku_code);

      expect(result.totalPhysical).toBe(25);
      expect(result.totalReserved).toBe(1);
      expect(result.totalAvailable).toBe(24);
      expect(result.balances).toHaveLength(2);
    });
  });

  describe('listMovementsForSku', () => {
    it('lanza NotFoundException si el SKU no existe', async () => {
      await expect(
        service.listMovementsForSku('no-existe', { page: 1, limit: 20 }),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
