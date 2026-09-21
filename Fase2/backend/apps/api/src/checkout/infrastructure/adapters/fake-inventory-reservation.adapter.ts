import { Injectable, ConflictException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import type {
  CartSnapshot,
  InventoryReservation,
  InventoryReservationPort,
  OperationContext,
} from '@sgo/contracts';

@Injectable()
export class FakeInventoryReservationAdapter
  implements InventoryReservationPort
{
  private readonly reservations = new Map<string, InventoryReservation>();
  private shouldFailStock = false;

  setShouldFailStock(fail: boolean): void {
    this.shouldFailStock = fail;
  }

  simulateExpiration(reservationId: string): void {
    const res = this.reservations.get(reservationId);
    if (res) {
      res.status = 'EXPIRED';
      res.expiresAt = new Date(Date.now() - 60_000).toISOString();
    }
  }

  async reserve(
    cart: CartSnapshot,
    ttlSeconds: number,
    _context: OperationContext,
  ): Promise<InventoryReservation> {
    if (this.shouldFailStock) {
      throw new ConflictException(
        'Stock insuficiente para completar la reserva de inventario.',
      );
    }

    const reservationId = `RES-${randomUUID()}`;
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();

    const reservation: InventoryReservation = {
      reservationId,
      status: 'ACTIVE',
      expiresAt,
      items: cart.items.map((item) => ({
        skuId: item.product.skuId,
        quantity: item.quantity,
        locationId: 'DC-01',
      })),
    };

    this.reservations.set(reservationId, reservation);
    return reservation;
  }

  async consume(
    reservationId: string,
    _context: OperationContext,
  ): Promise<void> {
    const res = this.reservations.get(reservationId);
    if (res) {
      res.status = 'CONSUMED';
    }
  }

  async release(
    reservationId: string,
    _context: OperationContext,
  ): Promise<void> {
    const res = this.reservations.get(reservationId);
    if (res) {
      res.status = 'RELEASED';
    }
  }

  getReservation(reservationId: string): InventoryReservation | undefined {
    return this.reservations.get(reservationId);
  }
}
