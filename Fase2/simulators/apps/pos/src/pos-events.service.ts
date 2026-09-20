import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  RequestTimeoutException,
  ServiceUnavailableException,
} from "@nestjs/common";
import type {
  PaginatedResult,
  PosEventRecord,
  ReceivePosEventInput,
} from "./domain/pos-event.js";
import {
  defaultScenario,
  isValidStoreId,
  type PosScenarioState,
} from "./domain/pos-scenario.js";
import { PosStoreRepository } from "./infrastructure/pos-store.repository.js";

// Si el operador activa TIMEOUT sin fijar un delay, igual debe tardar algo.
// Configurable vía POS_TIMEOUT_SCENARIO_DELAY_MS (ver Fase2/.env.example y
// el servicio `pos` en compose.yaml); se lee en cada solicitud para poder
// ajustarse en pruebas sin reiniciar el proceso.
function getDefaultTimeoutScenarioDelayMs(): number {
  return (
    Number.parseInt(
      process.env.POS_TIMEOUT_SCENARIO_DELAY_MS ?? "",
      10,
    ) || 5000
  );
}

@Injectable()
export class PosEventsService {
  constructor(private readonly repository: PosStoreRepository) {}

  async receiveEvent(
    storeId: string | undefined,
    input: ReceivePosEventInput,
  ): Promise<PosEventRecord> {
    this.assertValidStore(storeId);
    if (!input?.eventId?.trim()) {
      throw new BadRequestException("eventId es requerido.");
    }

    // Idempotencia por eventId+storeId: un reenvío nunca reprocesa el
    // escenario activo, siempre responde lo que ya se persistió.
    const existing = this.repository.findEvent(storeId, input.eventId);
    if (existing) {
      return existing;
    }

    const scenario = this.repository.getScenario(storeId);
    const effectiveDelay =
      scenario.scenario === "TIMEOUT" && scenario.delayMs <= 0
        ? getDefaultTimeoutScenarioDelayMs()
        : scenario.delayMs;
    if (effectiveDelay > 0) {
      await sleep(effectiveDelay);
    }

    this.consumeScenarioTurn(storeId, scenario);

    switch (scenario.scenario) {
      case "OFFLINE":
        throw new ServiceUnavailableException(
          `Tienda ${storeId} fuera de línea (simulado).`,
        );
      case "HTTP_500":
        throw new InternalServerErrorException(
          `Fallo interno simulado en ${storeId}.`,
        );
      case "TIMEOUT":
        throw new RequestTimeoutException(
          `Tiempo de espera agotado al notificar a ${storeId} (simulado).`,
        );
      case "DUPLICATE_ACK":
        return this.persistEvent(storeId, input, true);
      case "SUCCESS":
      default:
        return this.persistEvent(storeId, input, false);
    }
  }

  listEvents(
    storeId: string | undefined,
    page: number,
    limit: number,
  ): PaginatedResult<PosEventRecord> {
    this.assertValidStore(storeId);
    const { data, total } = this.repository.listEvents(storeId, page, limit);
    return {
      data,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  private persistEvent(
    storeId: string,
    input: ReceivePosEventInput,
    duplicate: boolean,
  ): PosEventRecord {
    const record: PosEventRecord = {
      eventId: input.eventId,
      storeId,
      type: input.type ?? null,
      payload: input.payload ?? null,
      ack: true,
      duplicate,
      receivedAt: new Date().toISOString(),
    };
    this.repository.saveEvent(record);
    return record;
  }

  /** Cuenta regresiva del escenario activo; vuelve a SUCCESS al agotarse. */
  private consumeScenarioTurn(
    storeId: string,
    scenario: PosScenarioState,
  ): void {
    if (scenario.affectedRequests === null) return;

    const remaining = scenario.affectedRequests - 1;
    this.repository.setScenario(
      remaining <= 0
        ? defaultScenario(storeId)
        : {
            ...scenario,
            affectedRequests: remaining,
            updatedAt: new Date().toISOString(),
          },
    );
  }

  private assertValidStore(
    storeId: string | undefined,
  ): asserts storeId is string {
    if (!storeId) {
      throw new BadRequestException("storeId es requerido.");
    }
    if (!isValidStoreId(storeId)) {
      throw new NotFoundException(
        `La tienda ${storeId} no existe (rango válido STORE-01..STORE-32).`,
      );
    }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
