import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  LOGIEXPRESS_SCENARIOS,
  type LogiExpressScenarioState,
  type LogiExpressScenarioType,
} from "./domain/logiexpress-scenario.js";
import type {
  LogiExpressShipmentStatus,
  PaginatedResult,
  ShipmentRecord,
  WebhookRecord,
} from "./domain/logiexpress-shipment.js";
import { LogiExpressRepository } from "./infrastructure/logiexpress.repository.js";
import { LogiexpressService } from "./logiexpress.service.js";

export interface SetLogiExpressScenarioInput {
  scenario: LogiExpressScenarioType;
  delayMs?: number;
  affectedRequests?: number | null;
}

export interface EmitWebhookInput {
  trackingId?: string;
  shipmentId?: string;
  status?: LogiExpressShipmentStatus;
  reason?: string;
}

@Injectable()
export class LogiexpressAdminService {
  constructor(
    private readonly repository: LogiExpressRepository,
    private readonly logiexpressService: LogiexpressService,
  ) {}

  getScenario(): LogiExpressScenarioState {
    return this.repository.getScenario();
  }

  setScenario(input: SetLogiExpressScenarioInput): LogiExpressScenarioState {
    if (!LOGIEXPRESS_SCENARIOS.includes(input.scenario)) {
      throw new BadRequestException(
        `scenario debe ser uno de: ${LOGIEXPRESS_SCENARIOS.join(", ")}.`,
      );
    }
    if (input.delayMs !== undefined && input.delayMs < 0) {
      throw new BadRequestException("delayMs no puede ser negativo.");
    }
    if (
      input.affectedRequests !== undefined &&
      input.affectedRequests !== null &&
      input.affectedRequests < 1
    ) {
      throw new BadRequestException(
        "affectedRequests debe ser mayor a 0, u omitirse/null para indefinido.",
      );
    }

    const state: LogiExpressScenarioState = {
      scenario: input.scenario,
      delayMs: input.delayMs ?? 0,
      affectedRequests:
        input.affectedRequests === undefined ? null : input.affectedRequests,
      failureCount: 0,
      updatedAt: new Date().toISOString(),
    };

    this.repository.setScenario(state);
    return state;
  }

  reset(): { reset: true } {
    this.repository.reset();
    return { reset: true };
  }

  listShipments(page = 1, limit = 20): PaginatedResult<ShipmentRecord> {
    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 20));
    return this.repository.listShipments(pageNum, limitNum);
  }

  listWebhooks(page = 1, limit = 20): PaginatedResult<WebhookRecord> {
    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(100, Math.max(1, Number(limit) || 20));
    return this.repository.listWebhooks(pageNum, limitNum);
  }

  emitWebhook(input: EmitWebhookInput): WebhookRecord {
    let shipment: ShipmentRecord | undefined;

    if (input.trackingId) {
      shipment = this.repository.findShipmentByTracking(input.trackingId);
    } else if (input.shipmentId) {
      shipment = this.repository.findShipmentById(input.shipmentId);
    }

    if (!shipment) {
      // Si no se proporcionó o no se encontró, tomamos el envío más reciente si existe
      const list = this.repository.listShipments(1, 1);
      if (list.data.length > 0) {
        shipment = list.data[0];
      }
    }

    if (!shipment) {
      throw new NotFoundException(
        "No hay envíos registrados para emitir el webhook. Cree un envío primero.",
      );
    }

    if (input.status) {
      shipment.status = input.status;
      shipment.updatedAt = new Date().toISOString();
      this.repository.saveShipment(shipment);
    }

    return this.logiexpressService.emitWebhookForShipment(
      shipment,
      input.status,
      input.reason,
    );
  }

  getStats() {
    return this.repository.getStats();
  }
}
