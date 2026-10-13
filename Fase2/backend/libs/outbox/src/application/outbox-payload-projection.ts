import { ORDER_PLACED_JOB_TYPE } from '@sgo/contracts/orders/checkout.contracts.js';
import { CREDIT_APPLICATION_DECIDED_EVENT_V1 } from '@sgo/contracts/credit/credit-events.contracts.js';
import {
  projectCreditDecisionPayload,
  type SafeCreditDecisionPayload,
} from './credit-decision-payload.projection.js';
export type { SafeCreditDecisionPayload } from './credit-decision-payload.projection.js';
import {
  INCIDENT_STATUS_NOTIFICATION_JOB_TYPE,
  ORDER_STATUS_NOTIFICATION_JOB_TYPE,
  PAYMENT_STATUS_NOTIFICATION_JOB_TYPE,
  SHIPMENT_INCIDENT_NOTIFICATION_JOB_TYPE,
} from '@sgo/contracts/notifications/notification.port.js';
import { PAYMENT_RECONCILIATION_JOB_TYPE } from '@sgo/contracts/payments/payment-reconciliation.contracts.js';
import { POS_INVENTORY_EVENT_JOB_TYPE } from '@sgo/contracts/pos-simulator/pos-delivery.contracts.js';
import type { OrderStatus } from '@sgo/contracts/orders/order.contracts.js';
import type {
  IncidentStatus,
  IncidentType,
} from '@sgo/contracts/incidents/incident.contracts.js';
import type { MovementType } from '@sgo/contracts/inventory/inventory.contracts.js';

const ORDER_STATUS_VALUES = [
  'PENDING_PAYMENT',
  'PAYMENT_UNKNOWN',
  'PAID',
  'PENDING_FISCAL',
  'CONFIRMED',
  'PREPARING',
  'IN_TRANSIT',
  'DELIVERED',
  'CANCELED',
  'REFUNDED',
] as const satisfies readonly OrderStatus[];
const ORDER_STATUSES = new Set<string>(ORDER_STATUS_VALUES);
const INCIDENT_TYPES = new Set<string>(['CHANGE', 'RETURN', 'DELIVERY_CHANGE']);
const INCIDENT_STATUSES = new Set<string>([
  'REPORTED',
  'APPROVED',
  'REJECTED',
  'PROCESSED',
  'COMPENSATING_PENDING',
  'CANCELLED',
]);

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ORDER_NUMBER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const CURRENCY_PATTERN = /^[A-Z]{3}$/;
const STORE_ID_PATTERN = /^STORE-(0[1-9]|[12]\d|3[0-2])$/;
const SKU_CODE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const MOVEMENT_TYPES = new Set<string>([
  'INBOUND',
  'OUTBOUND',
  'ADJUSTMENT',
] satisfies MovementType[]);

export interface SafeOrderStatusPayload {
  statusHistoryId: string;
  orderId: string;
  orderNumber: string;
  previousStatus: OrderStatus;
  newStatus: OrderStatus;
}

export interface SafeOrderPlacedPayload {
  orderId: string;
  orderNumber: string;
  occurredAt: string;
  total: {
    amountMinor: number;
    currency: string;
  };
}

export interface SafePaymentReconciliationPayload {
  paymentId: string;
  orderId: string;
}

export interface SafePaymentStatusPayload {
  paymentId: string;
  orderId: string;
  previousStatus: 'PENDING' | 'UNKNOWN';
  newStatus: 'UNKNOWN' | 'REJECTED';
}

export interface SafeIncidentStatusPayload {
  incidentId: string;
  incidentNumber: string;
  orderId: string;
  type: IncidentType;
  status: IncidentStatus;
}

export interface SafeShipmentIncidentPayload {
  shipmentId: string;
  orderId: string;
  orderNumber: string;
  status: 'INCIDENT';
}

export interface SafePosInventoryEventPayload {
  eventId: string;
  storeId: string;
  skuCode: string;
  movementType: MovementType;
  quantity: number;
  movementId: string;
}

export type SafeOutboxPayload =
  | SafeCreditDecisionPayload
  | SafeOrderStatusPayload
  | SafeOrderPlacedPayload
  | SafePaymentReconciliationPayload
  | SafePaymentStatusPayload
  | SafeIncidentStatusPayload
  | SafeShipmentIncidentPayload
  | SafePosInventoryEventPayload;

export function projectOutboxPayload(
  jobType: string,
  payloadVersion: number,
  aggregateType: string,
  aggregateId: string,
  payload: unknown,
): SafeOutboxPayload | null {
  if (!isUuid(aggregateId)) return null;

  if (jobType === CREDIT_APPLICATION_DECIDED_EVENT_V1 && payloadVersion === 1) {
    if (aggregateType !== 'CREDIT_APPLICATION') return null;
    return projectCreditDecisionPayload(aggregateId, payload);
  }

  if (jobType === ORDER_STATUS_NOTIFICATION_JOB_TYPE && payloadVersion === 1) {
    if (aggregateType !== 'ORDER') return null;
    return projectOrderStatusPayload(aggregateId, payload);
  }

  if (jobType === ORDER_PLACED_JOB_TYPE && payloadVersion === 1) {
    if (aggregateType !== 'ORDER') return null;
    return projectOrderPlacedPayload(aggregateId, payload);
  }

  if (jobType === PAYMENT_RECONCILIATION_JOB_TYPE && payloadVersion === 1) {
    if (aggregateType !== 'PAYMENT') return null;
    return projectPaymentReconciliationPayload(aggregateId, payload);
  }

  if (
    jobType === PAYMENT_STATUS_NOTIFICATION_JOB_TYPE &&
    payloadVersion === 1
  ) {
    if (aggregateType !== 'PAYMENT') return null;
    return projectPaymentStatusPayload(aggregateId, payload);
  }

  if (
    jobType === INCIDENT_STATUS_NOTIFICATION_JOB_TYPE &&
    payloadVersion === 1
  ) {
    if (aggregateType !== 'INCIDENT') return null;
    return projectIncidentStatusPayload(aggregateId, payload);
  }

  if (
    jobType === SHIPMENT_INCIDENT_NOTIFICATION_JOB_TYPE &&
    payloadVersion === 1
  ) {
    if (aggregateType !== 'SHIPMENT') return null;
    return projectShipmentIncidentPayload(aggregateId, payload);
  }

  if (jobType === POS_INVENTORY_EVENT_JOB_TYPE && payloadVersion === 1) {
    if (aggregateType !== 'POS_DELIVERY') return null;
    return projectPosInventoryEventPayload(payload);
  }

  return null;
}

function projectOrderStatusPayload(
  aggregateId: string,
  payload: unknown,
): SafeOrderStatusPayload | null {
  if (
    !hasExactKeys(payload, [
      'statusHistoryId',
      'orderId',
      'userId',
      'orderNumber',
      'previousStatus',
      'newStatus',
    ]) ||
    !isUuid(payload.orderId) ||
    payload.orderId !== aggregateId ||
    !isUuid(payload.statusHistoryId) ||
    !isUuid(payload.userId) ||
    !isOrderNumber(payload.orderNumber) ||
    !isOrderStatus(payload.previousStatus) ||
    !isOrderStatus(payload.newStatus)
  ) {
    return null;
  }

  return {
    statusHistoryId: payload.statusHistoryId,
    orderId: payload.orderId,
    orderNumber: payload.orderNumber,
    previousStatus: payload.previousStatus,
    newStatus: payload.newStatus,
  };
}

function projectOrderPlacedPayload(
  aggregateId: string,
  payload: unknown,
): SafeOrderPlacedPayload | null {
  if (
    !hasExactKeys(payload, ['orderId', 'orderNumber', 'occurredAt', 'total']) ||
    !isUuid(payload.orderId) ||
    payload.orderId !== aggregateId ||
    !isOrderNumber(payload.orderNumber) ||
    !isIsoTimestamp(payload.occurredAt) ||
    !hasExactKeys(payload.total, ['amountMinor', 'currency']) ||
    !isNonNegativeSafeInteger(payload.total.amountMinor) ||
    !isCurrency(payload.total.currency)
  ) {
    return null;
  }

  return {
    orderId: payload.orderId,
    orderNumber: payload.orderNumber,
    occurredAt: payload.occurredAt,
    total: {
      amountMinor: payload.total.amountMinor,
      currency: payload.total.currency,
    },
  };
}

function projectPaymentReconciliationPayload(
  aggregateId: string,
  payload: unknown,
): SafePaymentReconciliationPayload | null {
  if (
    !hasExactKeys(payload, ['paymentId', 'orderId']) ||
    !isUuid(payload.paymentId) ||
    payload.paymentId !== aggregateId ||
    !isUuid(payload.orderId)
  ) {
    return null;
  }

  return {
    paymentId: payload.paymentId,
    orderId: payload.orderId,
  };
}

function projectPaymentStatusPayload(
  aggregateId: string,
  payload: unknown,
): SafePaymentStatusPayload | null {
  if (
    !hasExactKeys(payload, [
      'paymentId',
      'orderId',
      'userId',
      'previousStatus',
      'newStatus',
    ]) ||
    !isUuid(payload.paymentId) ||
    payload.paymentId !== aggregateId ||
    !isUuid(payload.orderId) ||
    !isUuid(payload.userId) ||
    (payload.previousStatus !== 'PENDING' &&
      payload.previousStatus !== 'UNKNOWN') ||
    (payload.newStatus !== 'UNKNOWN' && payload.newStatus !== 'REJECTED') ||
    payload.previousStatus === payload.newStatus
  ) {
    return null;
  }

  return {
    paymentId: payload.paymentId,
    orderId: payload.orderId,
    previousStatus: payload.previousStatus,
    newStatus: payload.newStatus,
  };
}

function projectIncidentStatusPayload(
  aggregateId: string,
  payload: unknown,
): SafeIncidentStatusPayload | null {
  if (
    !hasExactKeys(payload, [
      'incidentId',
      'userId',
      'orderId',
      'incidentNumber',
      'type',
      'status',
    ]) ||
    !isUuid(payload.incidentId) ||
    payload.incidentId !== aggregateId ||
    !isUuid(payload.userId) ||
    !isUuid(payload.orderId) ||
    !isIncidentNumber(payload.incidentNumber) ||
    !isIncidentType(payload.type) ||
    !isIncidentStatus(payload.status)
  ) {
    return null;
  }

  return {
    incidentId: payload.incidentId,
    incidentNumber: payload.incidentNumber,
    orderId: payload.orderId,
    type: payload.type,
    status: payload.status,
  };
}

function projectShipmentIncidentPayload(
  aggregateId: string,
  payload: unknown,
): SafeShipmentIncidentPayload | null {
  if (
    !hasExactKeys(payload, [
      'shipmentId',
      'orderId',
      'userId',
      'orderNumber',
      'status',
    ]) ||
    !isUuid(payload.shipmentId) ||
    payload.shipmentId !== aggregateId ||
    !isUuid(payload.orderId) ||
    !isUuid(payload.userId) ||
    !isOrderNumber(payload.orderNumber) ||
    payload.status !== 'INCIDENT'
  ) {
    return null;
  }

  return {
    shipmentId: payload.shipmentId,
    orderId: payload.orderId,
    orderNumber: payload.orderNumber,
    status: 'INCIDENT',
  };
}

function projectPosInventoryEventPayload(
  payload: unknown,
): SafePosInventoryEventPayload | null {
  if (
    !hasExactKeys(payload, [
      'eventId',
      'storeId',
      'skuCode',
      'movementType',
      'quantity',
      'movementId',
    ]) ||
    !isUuid(payload.eventId) ||
    !isStoreId(payload.storeId) ||
    !isSkuCode(payload.skuCode) ||
    !isMovementType(payload.movementType) ||
    !isSafeInteger(payload.quantity) ||
    !isUuid(payload.movementId) ||
    payload.eventId !== payload.movementId
  ) {
    return null;
  }

  return {
    eventId: payload.eventId,
    storeId: payload.storeId,
    skuCode: payload.skuCode,
    movementType: payload.movementType,
    quantity: payload.quantity,
    movementId: payload.movementId,
  };
}

function hasExactKeys(
  value: unknown,
  expectedKeys: readonly string[],
): value is Record<string, unknown> {
  if (!isRecord(value)) return false;
  const keys = Object.keys(value);
  return (
    keys.length === expectedKeys.length &&
    expectedKeys.every((key) => Object.hasOwn(value, key))
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

function isOrderNumber(value: unknown): value is string {
  return typeof value === 'string' && ORDER_NUMBER_PATTERN.test(value);
}

function isIncidentNumber(value: unknown): value is string {
  return (
    typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(value)
  );
}

function isIncidentType(value: unknown): value is IncidentType {
  return typeof value === 'string' && INCIDENT_TYPES.has(value);
}

function isIncidentStatus(value: unknown): value is IncidentStatus {
  return typeof value === 'string' && INCIDENT_STATUSES.has(value);
}

function isOrderStatus(value: unknown): value is OrderStatus {
  return typeof value === 'string' && ORDER_STATUSES.has(value);
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isCurrency(value: unknown): value is string {
  return typeof value === 'string' && CURRENCY_PATTERN.test(value);
}

function isStoreId(value: unknown): value is string {
  return typeof value === 'string' && STORE_ID_PATTERN.test(value);
}

function isSkuCode(value: unknown): value is string {
  return typeof value === 'string' && SKU_CODE_PATTERN.test(value);
}

function isMovementType(value: unknown): value is MovementType {
  return typeof value === 'string' && MOVEMENT_TYPES.has(value);
}

function isSafeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

function isIsoTimestamp(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const timestamp = new Date(value);
  return (
    !Number.isNaN(timestamp.getTime()) && timestamp.toISOString() === value
  );
}
