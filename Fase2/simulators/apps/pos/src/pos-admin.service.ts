import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  isValidStoreId,
  POS_SCENARIOS,
  type PosScenarioState,
  type PosScenarioType,
} from "./domain/pos-scenario.js";
import { PosStoreRepository } from "./infrastructure/pos-store.repository.js";

export interface SetScenarioInput {
  storeId: string;
  scenario: PosScenarioType;
  delayMs?: number;
  affectedRequests?: number | null;
}

export interface ResetInput {
  storeId?: string;
}

export interface ResetResult {
  storeId?: string;
  reset: true;
}

@Injectable()
export class PosAdminService {
  constructor(private readonly repository: PosStoreRepository) {}

  getScenario(storeId: string | undefined): PosScenarioState {
    this.assertValidStore(storeId);
    return this.repository.getScenario(storeId);
  }

  setScenario(input: SetScenarioInput): PosScenarioState {
    this.assertValidStore(input?.storeId);
    if (!POS_SCENARIOS.includes(input.scenario)) {
      throw new BadRequestException(
        `scenario debe ser uno de: ${POS_SCENARIOS.join(", ")}.`,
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

    const state: PosScenarioState = {
      storeId: input.storeId,
      scenario: input.scenario,
      delayMs: input.delayMs ?? 0,
      affectedRequests:
        input.affectedRequests === undefined ? null : input.affectedRequests,
      updatedAt: new Date().toISOString(),
    };
    this.repository.setScenario(state);
    return state;
  }

  reset(input: ResetInput): ResetResult {
    if (input?.storeId) {
      this.assertValidStore(input.storeId);
      this.repository.resetStore(input.storeId);
      return { storeId: input.storeId, reset: true };
    }
    this.repository.resetAll();
    return { reset: true };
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
