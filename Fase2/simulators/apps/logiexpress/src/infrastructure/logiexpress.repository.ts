import { Injectable } from "@nestjs/common";
import type {
  LogiExpressScenarioState,
} from "../domain/logiexpress-scenario.js";
import type {
  PaginatedResult,
  ShipmentRecord,
  WebhookRecord,
} from "../domain/logiexpress-shipment.js";

const DEFAULT_SCENARIO: LogiExpressScenarioState = {
  scenario: "SUCCESS",
  delayMs: 0,
  affectedRequests: null,
  failureCount: 0,
  updatedAt: new Date().toISOString(),
};

@Injectable()
export class LogiExpressRepository {
  private scenarioState: LogiExpressScenarioState = { ...DEFAULT_SCENARIO };
  private readonly shipments = new Map<string, ShipmentRecord>();
  private readonly shipmentsByTracking = new Map<string, ShipmentRecord>();
  private readonly shipmentsByIdempotency = new Map<string, ShipmentRecord>();
  private readonly shipmentsByOrderId = new Map<string, ShipmentRecord>();
  private readonly webhooks: WebhookRecord[] = [];

  getScenario(): LogiExpressScenarioState {
    return { ...this.scenarioState };
  }

  setScenario(state: LogiExpressScenarioState): void {
    this.scenarioState = { ...state, updatedAt: new Date().toISOString() };
  }

  incrementFailureCount(): number {
    this.scenarioState.failureCount += 1;
    return this.scenarioState.failureCount;
  }

  saveShipment(shipment: ShipmentRecord): void {
    this.shipments.set(shipment.id, shipment);
    this.shipmentsByTracking.set(shipment.trackingId, shipment);
    if (shipment.idempotencyKey) {
      this.shipmentsByIdempotency.set(shipment.idempotencyKey, shipment);
    }
    if (shipment.orderId) {
      this.shipmentsByOrderId.set(shipment.orderId, shipment);
    }
  }

  findShipmentById(id: string): ShipmentRecord | undefined {
    return this.shipments.get(id);
  }

  findShipmentByTracking(trackingId: string): ShipmentRecord | undefined {
    return this.shipmentsByTracking.get(trackingId);
  }

  findShipmentByIdempotencyKey(key: string): ShipmentRecord | undefined {
    return this.shipmentsByIdempotency.get(key);
  }

  findShipmentByOrderId(orderId: string): ShipmentRecord | undefined {
    return this.shipmentsByOrderId.get(orderId);
  }

  listShipments(page = 1, limit = 20): PaginatedResult<ShipmentRecord> {
    const all = Array.from(this.shipments.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
    const total = all.length;
    const offset = (page - 1) * limit;
    const data = all.slice(offset, offset + limit);
    return {
      data,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  saveWebhook(record: WebhookRecord): void {
    this.webhooks.unshift(record);
  }

  listWebhooks(page = 1, limit = 20): PaginatedResult<WebhookRecord> {
    const total = this.webhooks.length;
    const offset = (page - 1) * limit;
    const data = this.webhooks.slice(offset, offset + limit);
    return {
      data,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  getStats(): { totalShipments: number; totalWebhooksSent: number } {
    return {
      totalShipments: this.shipments.size,
      totalWebhooksSent: this.webhooks.length,
    };
  }

  reset(): void {
    this.scenarioState = { ...DEFAULT_SCENARIO, updatedAt: new Date().toISOString() };
    this.shipments.clear();
    this.shipmentsByTracking.clear();
    this.shipmentsByIdempotency.clear();
    this.shipmentsByOrderId.clear();
    this.webhooks.length = 0;
  }
}
