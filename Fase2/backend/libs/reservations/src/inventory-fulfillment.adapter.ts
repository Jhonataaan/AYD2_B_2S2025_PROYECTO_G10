import { BadRequestException, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { EntityManager } from 'typeorm';
import {
  POS_INVENTORY_EVENT_JOB_TYPE,
  type InventoryFulfillment,
  type InventoryFulfillmentOptions,
  type InventoryFulfillmentPort,
  type OperationContext,
  type PosInventoryEventJobPayload,
} from '@sgo/contracts';
import { OutboxService } from '@sgo/outbox';
import { PosDeliveryStore } from '@sgo/pos-integration';
import { ReservationsStore, type FulfilledMovement } from './reservations.store.js';

/**
 * Implementación de `InventoryFulfillmentPort`. Vive en la lib (no en
 * apps/api) porque la usan en proceso tanto la API
 * (`POST /reservations/:id/fulfill`) como el worker de despacho.
 */
@Injectable()
export class InventoryFulfillmentAdapter implements InventoryFulfillmentPort {
  constructor(
    private readonly store: ReservationsStore,
    private readonly outboxService: OutboxService,
    private readonly posDeliveryStore: PosDeliveryStore,
  ) {}

  async fulfill(
    reservationId: string,
    context: OperationContext,
    options: InventoryFulfillmentOptions = {},
  ): Promise<InventoryFulfillment> {
    if (!context.actorId && !options.systemActor) {
      throw new BadRequestException(
        'Se requiere actorId en el contexto (o un actor de sistema) para despachar inventario.',
      );
    }

    const result = await this.store.fulfillReservation(
      reservationId,
      context.actorId
        ? { actorId: context.actorId, correlationId: context.correlationId }
        : { actorSystem: options.systemActor, correlationId: context.correlationId },
      (manager, movement) =>
        this.enqueuePosEvent(manager, movement, context.correlationId),
    );

    return {
      reservationId: result.reservationId,
      alreadyFulfilled: result.alreadyFulfilled,
      items: result.items.map((item) => ({
        skuId: item.skuId,
        skuCode: item.skuCode,
        locationId: item.locationId,
        quantity: item.quantity,
        movementId: item.movementId,
        physicalAfter: item.physicalAfter,
        reservedAfter: item.reservedAfter,
      })),
    };
  }

  /** Mismo criterio que InventoryService.createMovement: solo STORE-XX tiene POS. */
  private async enqueuePosEvent(
    manager: EntityManager,
    movement: FulfilledMovement,
    correlationId: string,
  ): Promise<void> {
    if (movement.locationType !== 'STORE') return;

    const deliveryId = randomUUID();
    const jobPayload: PosInventoryEventJobPayload = {
      eventId: movement.movementId,
      storeId: movement.locationId,
      skuCode: movement.skuCode,
      movementType: 'OUTBOUND',
      quantity: -movement.quantity,
      movementId: movement.movementId,
    };

    const outboxJobId = await this.outboxService.enqueue(manager, {
      jobType: POS_INVENTORY_EVENT_JOB_TYPE,
      aggregateType: 'POS_DELIVERY',
      aggregateId: deliveryId,
      payloadVersion: 1,
      payload: jobPayload,
      deduplicationKey: `pos-delivery:${movement.movementId}`,
      correlationId,
    });

    await this.posDeliveryStore.createDeliveryRecord(manager, {
      id: deliveryId,
      eventId: movement.movementId,
      storeId: movement.locationId,
      movementId: movement.movementId,
      skuId: movement.skuId,
      outboxJobId,
      payloadVersion: 1,
      correlationId,
    });
  }
}
