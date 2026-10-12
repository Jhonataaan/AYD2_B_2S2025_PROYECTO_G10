import { BadRequestException } from '@nestjs/common';
import type { OrderStatus } from '@sgo/contracts';

export const ALLOWED_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  PENDING_PAYMENT: ['PAYMENT_UNKNOWN', 'PAID', 'PENDING_FISCAL', 'CREDIT_PENDING', 'CANCELED'],
  CREDIT_PENDING: ['CONFIRMED', 'PENDING_FISCAL', 'PAID', 'PENDING_PAYMENT', 'CANCELED'],
  PAYMENT_UNKNOWN: ['PAID', 'PENDING_FISCAL', 'CANCELED'],
  PAID: ['PENDING_FISCAL', 'CANCELED', 'REFUNDED'],
  PENDING_FISCAL: ['CONFIRMED', 'REFUNDED'],
  CONFIRMED: ['PREPARING', 'CANCELED', 'REFUNDED'],
  PREPARING: ['IN_TRANSIT', 'CANCELED', 'REFUNDED'],
  IN_TRANSIT: ['DELIVERED', 'REFUNDED'],
  DELIVERED: ['REFUNDED'],
  CANCELED: [],
  REFUNDED: [],
};

export function canTransitionOrder(
  currentStatus: OrderStatus,
  targetStatus: OrderStatus,
): boolean {
  if (currentStatus === targetStatus) {
    return false;
  }
  const allowed = ALLOWED_TRANSITIONS[currentStatus] ?? [];
  return allowed.includes(targetStatus);
}

export function assertValidOrderTransition(
  currentStatus: OrderStatus,
  targetStatus: OrderStatus,
): void {
  if (!canTransitionOrder(currentStatus, targetStatus)) {
    throw new BadRequestException({
      title: 'Transición de estado inválida',
      detail: `No se puede transicionar una orden de estado "${currentStatus}" a "${targetStatus}".`,
      code: 'INVALID_ORDER_STATE_TRANSITION',
      currentStatus,
      targetStatus,
      allowedTransitions: ALLOWED_TRANSITIONS[currentStatus] ?? [],
    });
  }
}
