import type { OperationContext } from '../common/operation-context.js';

export const INVENTORY_FULFILLMENT_PORT = Symbol('INVENTORY_FULFILLMENT_PORT');

/**
 * Salida física de una reserva ya CONSUMED: convierte las unidades
 * "comprometidas pero no despachadas" (reserved) en un OUTBOUND real
 * (physical - q, reserved - q) en la ubicación asignada por la reserva.
 *
 * Puerto separado de `InventoryReservationPort` a propósito: ese puerto está
 * congelado para Órdenes/checkout (fakes incluidos); agregarle un método
 * rompería a cualquier implementador existente. Lo consumen el worker de
 * despacho al emitir una guía, el worker de facturación para recogidas en
 * tienda y el endpoint API de fulfillment manual.
 */
export interface InventoryFulfillmentItem {
  skuId: string;
  skuCode: string;
  locationId: string;
  quantity: number;
  movementId: string;
  physicalAfter: number;
  reservedAfter: number;
}

export interface InventoryFulfillment {
  reservationId: string;
  /** true si la reserva ya se había despachado antes (llamada repetida, no-op). */
  alreadyFulfilled: boolean;
  items: InventoryFulfillmentItem[];
}

export interface InventoryFulfillmentOptions {
  /**
   * Actor de sistema cuando no hay usuario detrás (p. ej. el worker de
   * despacho): 'worker:shipment-dispatch'. Si viene `context.actorId`, se usa
   * el usuario.
   */
  systemActor?: string;
}

export interface InventoryFulfillmentPort {
  /**
   * Idempotente: una segunda llamada sobre una reserva ya despachada NO es un
   * error; responde `alreadyFulfilled: true` con los mismos movimientos y no
   * vuelve a descontar. Apto para reintentos por fallos de red.
   */
  fulfill(
    reservationId: string,
    context: OperationContext,
    options?: InventoryFulfillmentOptions,
  ): Promise<InventoryFulfillment>;
}
