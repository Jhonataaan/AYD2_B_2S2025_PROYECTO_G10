import { BadRequestException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { POS_INVENTORY_EVENT_JOB_TYPE } from '@sgo/contracts';
import type { OutboxService } from '@sgo/outbox';
import type { PosDeliveryStore } from '@sgo/pos-integration';
import type { FulfilledMovement, ReservationsStore } from './reservations.store.js';
import { InventoryFulfillmentAdapter } from './inventory-fulfillment.adapter.js';

describe('InventoryFulfillmentAdapter', () => {
  const manager = { tag: 'tx-manager' };
  let movements: FulfilledMovement[];
  let store: { fulfillReservation: ReturnType<typeof vi.fn> };
  let outbox: { enqueue: ReturnType<typeof vi.fn> };
  let posDeliveries: { createDeliveryRecord: ReturnType<typeof vi.fn> };
  let adapter: InventoryFulfillmentAdapter;

  function movement(overrides: Partial<FulfilledMovement>): FulfilledMovement {
    return {
      skuId: 'sku-1',
      skuCode: 'SKU-1',
      locationId: 'DC-01',
      locationType: 'DC',
      quantity: 2,
      movementId: 'mov-1',
      physicalAfter: 8,
      reservedAfter: 0,
      ...overrides,
    };
  }

  beforeEach(() => {
    movements = [];
    store = {
      // Simula al store: invoca onMovement por cada movimiento dentro de "la transacción".
      fulfillReservation: vi.fn(async (id, _params, onMovement) => {
        for (const m of movements) await onMovement(manager, m);
        return { reservationId: id, alreadyFulfilled: false, items: movements };
      }),
    };
    outbox = { enqueue: vi.fn().mockResolvedValue('job-1') };
    posDeliveries = { createDeliveryRecord: vi.fn().mockResolvedValue(undefined) };
    adapter = new InventoryFulfillmentAdapter(
      store as unknown as ReservationsStore,
      outbox as unknown as OutboxService,
      posDeliveries as unknown as PosDeliveryStore,
    );
  });

  it('encola un evento POS OUTBOUND solo para ítems despachados desde una tienda', async () => {
    movements = [
      movement({ movementId: 'mov-dc', locationId: 'DC-01', locationType: 'DC' }),
      movement({ movementId: 'mov-store', locationId: 'STORE-07', locationType: 'STORE', quantity: 3 }),
    ];

    const result = await adapter.fulfill('res-1', { actorId: 'ops-1', correlationId: 'corr-1' });

    expect(result.items).toHaveLength(2);
    expect(outbox.enqueue).toHaveBeenCalledTimes(1);
    expect(outbox.enqueue).toHaveBeenCalledWith(
      manager,
      expect.objectContaining({
        jobType: POS_INVENTORY_EVENT_JOB_TYPE,
        deduplicationKey: 'pos-delivery:mov-store',
        payload: expect.objectContaining({
          storeId: 'STORE-07',
          movementType: 'OUTBOUND',
          quantity: -3,
        }),
      }),
    );
    expect(posDeliveries.createDeliveryRecord).toHaveBeenCalledWith(
      manager,
      expect.objectContaining({ storeId: 'STORE-07', eventId: 'mov-store', outboxJobId: 'job-1' }),
    );
  });

  it('sin usuario usa el actor de sistema (worker de despacho)', async () => {
    await adapter.fulfill('res-1', { correlationId: 'corr-1' }, { systemActor: 'worker:shipment-dispatch' });

    expect(store.fulfillReservation).toHaveBeenCalledWith(
      'res-1',
      { actorSystem: 'worker:shipment-dispatch', correlationId: 'corr-1' },
      expect.any(Function),
    );
  });

  it('exige actorId o actor de sistema (el movimiento OUTBOUND es auditable por actor)', async () => {
    await expect(adapter.fulfill('res-1', { correlationId: 'corr-1' })).rejects.toThrow(
      BadRequestException,
    );
    expect(store.fulfillReservation).not.toHaveBeenCalled();
  });
});
