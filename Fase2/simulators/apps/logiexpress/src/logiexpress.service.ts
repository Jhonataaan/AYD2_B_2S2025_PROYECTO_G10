import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { createHmac, randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import type {
  LogiExpressShipmentItem,
  LogiExpressShipmentStatus,
  ShipmentRecord,
  WebhookRecord,
} from "./domain/logiexpress-shipment.js";
import { LogiExpressRepository } from "./infrastructure/logiexpress.repository.js";

export interface CreateShipmentInput {
  orderId: string;
  originLocationId?: string;
  recipientName: string;
  address: string;
  city?: string;
  department?: string;
  phone: string;
  items?: LogiExpressShipmentItem[];
}

export interface UpdateShipmentStatusInput {
  status: LogiExpressShipmentStatus;
  reason?: string;
}

@Injectable()
export class LogiexpressService {
  private readonly webhookSecret =
    process.env.LOGIEXPRESS_WEBHOOK_SECRET || "dev_logiexpress_webhook_secret";

  constructor(private readonly repository: LogiExpressRepository) {}

  async createShipment(
    input: CreateShipmentInput,
    idempotencyKey?: string,
  ): Promise<ShipmentRecord> {
    const scenarioState = this.repository.getScenario();

    // 1. Inyección de escenarios de fallo previo
    if (scenarioState.scenario === "HTTP_500") {
      throw new InternalServerErrorException(
        "LogiExpress: Falla interna de servidor (escenario HTTP_500 simulado).",
      );
    }

    if (scenarioState.scenario === "ADDRESS_REJECTED") {
      throw new UnprocessableEntityException(
        "LogiExpress: Dirección de entrega fuera de cobertura logística (escenario ADDRESS_REJECTED simulado).",
      );
    }

    if (scenarioState.scenario === "FAIL_FIRST_N") {
      const limit = scenarioState.affectedRequests ?? 1;
      if (scenarioState.failureCount < limit) {
        this.repository.incrementFailureCount();
        throw new InternalServerErrorException(
          `LogiExpress: Falla transitoria (${scenarioState.failureCount + 1}/${limit}) (escenario FAIL_FIRST_N).`,
        );
      }
    }

    // 2. Validación de idempotencia
    if (idempotencyKey) {
      const existing = this.repository.findShipmentByIdempotencyKey(idempotencyKey);
      if (existing) {
        return existing;
      }
    }

    if (input.orderId) {
      const existingByOrder = this.repository.findShipmentByOrderId(input.orderId);
      if (existingByOrder) {
        return existingByOrder;
      }
    }

    // 3. Validación de campos obligatorios
    if (!input.orderId?.trim()) {
      throw new BadRequestException("orderId es obligatorio.");
    }
    if (!input.recipientName?.trim()) {
      throw new BadRequestException("recipientName es obligatorio.");
    }
    if (!input.address?.trim()) {
      throw new BadRequestException("address es obligatoria.");
    }
    if (!input.phone?.trim()) {
      throw new BadRequestException("phone es obligatorio.");
    }

    // 4. Crear nuevo envío
    const now = new Date().toISOString();
    const id = randomUUID();
    const trackingId = `LOGI-${Math.floor(100000 + Math.random() * 900000)}`;

    const shipment: ShipmentRecord = {
      id,
      trackingId,
      orderId: input.orderId.trim(),
      originLocationId: input.originLocationId?.trim() || "DC-01",
      recipientName: input.recipientName.trim(),
      address: input.address.trim(),
      city: input.city?.trim() || "Guatemala",
      department: input.department?.trim() || "Guatemala",
      phone: input.phone.trim(),
      status: "CREATED",
      items: input.items || [],
      idempotencyKey: idempotencyKey?.trim(),
      createdAt: now,
      updatedAt: now,
    };

    this.repository.saveShipment(shipment);

    // 5. Escenario de timeout posterior a la creación de la guía
    if (scenarioState.scenario === "TIMEOUT_AFTER_GUIDE") {
      const delay = scenarioState.delayMs > 0 ? scenarioState.delayMs : 6000;
      await sleep(delay);
    } else if (scenarioState.delayMs > 0) {
      await sleep(scenarioState.delayMs);
    }

    return shipment;
  }

  getShipment(idOrTracking: string): ShipmentRecord {
    const shipment =
      this.repository.findShipmentById(idOrTracking) ||
      this.repository.findShipmentByTracking(idOrTracking);

    if (!shipment) {
      throw new NotFoundException(
        `Envío "${idOrTracking}" no encontrado en LogiExpress.`,
      );
    }

    return shipment;
  }

  async updateShipmentStatus(
    idOrTracking: string,
    input: UpdateShipmentStatusInput,
  ): Promise<{ shipment: ShipmentRecord; webhook: WebhookRecord }> {
    const shipment = this.getShipment(idOrTracking);
    shipment.status = input.status;
    shipment.updatedAt = new Date().toISOString();
    this.repository.saveShipment(shipment);

    const webhook = this.emitWebhookForShipment(shipment, input.status, input.reason);
    return { shipment, webhook };
  }

  emitWebhookForShipment(
    shipment: ShipmentRecord,
    status?: LogiExpressShipmentStatus,
    reason?: string,
  ): WebhookRecord {
    const scenarioState = this.repository.getScenario();
    const effectiveStatus = status || shipment.status;
    const eventId = `evt-${randomUUID()}`;

    let timestamp = new Date().toISOString();
    let isOutOfOrder = false;

    if (scenarioState.scenario === "OUT_OF_ORDER_WEBHOOK") {
      isOutOfOrder = true;
      // Marca de tiempo intencionalmente atrasada 2 horas
      timestamp = new Date(Date.now() - 7200000).toISOString();
    }

    const payload = {
      eventId,
      eventType: "shipment.status_updated",
      shipmentId: shipment.id,
      trackingId: shipment.trackingId,
      orderId: shipment.orderId,
      status: effectiveStatus,
      timestamp,
      reason: reason || undefined,
    };

    let signature = this.signPayload(payload);

    if (scenarioState.scenario === "BAD_SIGNATURE") {
      signature = `corrupted_${signature.substring(10)}`;
    }

    const webhookRecord: WebhookRecord = {
      ...payload,
      signature,
      isOutOfOrder,
      sentAt: new Date().toISOString(),
    };

    this.repository.saveWebhook(webhookRecord);
    this.dispatchWebhook(webhookRecord);

    if (scenarioState.scenario === "DUPLICATE_WEBHOOK") {
      const duplicateRecord: WebhookRecord = {
        ...webhookRecord,
        isDuplicate: true,
        sentAt: new Date().toISOString(),
      };
      this.repository.saveWebhook(duplicateRecord);
      this.dispatchWebhook(duplicateRecord);
    }

    return webhookRecord;
  }

  private dispatchWebhook(record: WebhookRecord): void {
    const webhookUrl =
      process.env.SGO_WEBHOOK_URL ||
      process.env.LOGIEXPRESS_WEBHOOK_URL ||
      "http://api:3000/shipments/webhooks/logiexpress";

    try {
      fetch(webhookUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-logiexpress-signature": record.signature,
        },
        body: JSON.stringify(record),
      }).catch(() => {
        // En entorno de test o simulador aislado, la URL puede no responder
      });
    } catch {
      // Ignorar fallos de red en modo offline o tests
    }
  }

  signPayload(payload: object): string {
    const serialized = JSON.stringify(payload);
    return createHmac("sha256", this.webhookSecret)
      .update(serialized)
      .digest("hex");
  }

  verifySignature(payload: object, signature: string): boolean {
    const expected = this.signPayload(payload);
    return expected === signature;
  }
}
