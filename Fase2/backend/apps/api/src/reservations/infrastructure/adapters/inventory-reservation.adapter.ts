import { BadRequestException, Injectable } from '@nestjs/common';
import type {
  CartSnapshot,
  InventoryReservation,
  InventoryReservationPort,
  OperationContext,
} from '@sgo/contracts';
import { ReservationsStore } from '@sgo/reservations';

/**
 * Implementación real de `InventoryReservationPort` (SGO2-9), reemplaza al
 * `FakeInventoryReservationAdapter` de checkout. Traduce el `CartSnapshot`
 * congelado del puerto a los ítems genéricos que espera `ReservationsStore`.
 */
@Injectable()
export class InventoryReservationAdapter implements InventoryReservationPort {
  constructor(private readonly store: ReservationsStore) {}

  async reserve(
    cart: CartSnapshot,
    ttlSeconds: number,
    context: OperationContext,
  ): Promise<InventoryReservation> {
    // `cart.customerId` referencia identity.customers (mismo dueño que el
    // carrito); la reserva se atribuye al usuario autenticado
    // (identity.users), igual que orders.customer_id.
    if (!context.actorId) {
      throw new BadRequestException(
        'Se requiere actorId en el contexto para reservar inventario.',
      );
    }

    const record = await this.store.createReservation({
      customerId: context.actorId,
      channel: cart.channel,
      cartId: cart.cartId,
      items: cart.items.map((item) => ({
        skuId: item.product.skuId,
        quantity: item.quantity,
      })),
      ttlSeconds,
      idempotencyKey: `checkout-reserve:${cart.cartId}:${cart.version}`,
      correlationId: context.correlationId,
    });

    return {
      reservationId: record.id,
      status: record.status,
      expiresAt: record.expiresAt.toISOString(),
      items: record.items.map((item) => ({
        skuId: item.skuId,
        quantity: item.quantity,
        locationId: item.locationId,
      })),
    };
  }

  async consume(reservationId: string): Promise<void> {
    await this.store.consumeReservation(reservationId);
  }

  async release(reservationId: string): Promise<void> {
    await this.store.releaseReservation(reservationId);
  }
}
