import type { OperationContext } from '../common/operation-context.js';

export const LOGISTICS_PROVIDER_PORT = Symbol('LOGISTICS_PROVIDER_PORT');

export interface ShipmentRequest {
  orderId: string;
  originLocationId: string;
  recipientName: string;
  address: string;
  phone: string;
}

export interface ShipmentResult {
  externalShipmentId: string;
  trackingCode: string;
  status: 'CREATED' | 'REJECTED';
  reason?: string;
}

export interface LogisticsProviderPort {
  createShipment(
    request: ShipmentRequest,
    context: OperationContext,
  ): Promise<ShipmentResult>;
  getShipment(
    idOrTracking: string,
    context: OperationContext,
  ): Promise<ShipmentResult>;
  getShipmentStatus(
    externalShipmentId: string,
    context: OperationContext,
  ): Promise<string>;
  validateWebhook(
    rawBody: string | Buffer,
    signature: string,
    timestamp?: string,
  ): boolean;
}
