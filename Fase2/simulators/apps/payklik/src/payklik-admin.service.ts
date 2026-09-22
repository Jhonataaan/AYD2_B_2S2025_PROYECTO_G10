import { BadRequestException, Injectable } from '@nestjs/common';
import {
  PAYKLIK_SCENARIOS,
  type PayklikScenarioState,
  type PayklikScenarioType,
} from './domain/payklik-scenario.js';
import { PayklikStoreRepository } from './infrastructure/payklik-store.repository.js';

const MAX_TIMEOUT_DELAY_MS = 60_000;
/** Mayor que el timeout de 5 s del adaptador, para que el corte sea real. */
const DEFAULT_TIMEOUT_DELAY_MS = 6_000;

const TIMEOUT_SCENARIOS: readonly PayklikScenarioType[] = [
  'TIMEOUT_BEFORE_PROCESSING',
  'TIMEOUT_AFTER_PROCESSING',
];

@Injectable()
export class PayklikAdminService {
  constructor(private readonly repository: PayklikStoreRepository) {}

  getScenario(): PayklikScenarioState {
    return this.repository.getScenario();
  }

  setScenario(rawInput: unknown): PayklikScenarioState {
    if (!rawInput || typeof rawInput !== 'object' || Array.isArray(rawInput)) {
      throw new BadRequestException(
        'El cuerpo debe ser un objeto de escenario.',
      );
    }

    const input = rawInput as Record<string, unknown>;
    if (
      typeof input.scenario !== 'string' ||
      !PAYKLIK_SCENARIOS.includes(input.scenario as PayklikScenarioType)
    ) {
      throw new BadRequestException(
        `scenario debe ser uno de: ${PAYKLIK_SCENARIOS.join(', ')}.`,
      );
    }

    const scenario = input.scenario as PayklikScenarioType;
    const { failFirstN, delayMs } = input;

    if (scenario === 'FAIL_FIRST_N') {
      if (
        typeof failFirstN !== 'number' ||
        !Number.isInteger(failFirstN) ||
        failFirstN < 1 ||
        failFirstN > 1000
      ) {
        throw new BadRequestException(
          'failFirstN debe ser un entero entre 1 y 1000.',
        );
      }
    } else if (failFirstN !== undefined) {
      throw new BadRequestException(
        'failFirstN solo se permite con el escenario FAIL_FIRST_N.',
      );
    }

    const isTimeout = TIMEOUT_SCENARIOS.includes(scenario);
    if (isTimeout) {
      if (
        delayMs !== undefined &&
        (typeof delayMs !== 'number' ||
          !Number.isInteger(delayMs) ||
          delayMs < 0 ||
          delayMs > MAX_TIMEOUT_DELAY_MS)
      ) {
        throw new BadRequestException(
          'delayMs debe ser un entero entre 0 y 60000.',
        );
      }
    } else if (delayMs !== undefined) {
      throw new BadRequestException(
        'delayMs solo se permite con los escenarios TIMEOUT_*.',
      );
    }

    const current = this.repository.getScenario();
    const state: PayklikScenarioState = {
      scenario,
      remainingFailures:
        scenario === 'FAIL_FIRST_N' ? (failFirstN as number) : 0,
      delayMs: isTimeout
        ? ((delayMs as number | undefined) ?? getDefaultTimeoutDelayMs())
        : 0,
      requestCount: current.requestCount,
      updatedAt: new Date().toISOString(),
    };
    this.repository.setScenario(state);
    return state;
  }

  reset(): { reset: true } {
    this.repository.reset();
    return { reset: true };
  }
}

function getDefaultTimeoutDelayMs(): number {
  const value = Number.parseInt(
    process.env.PAYKLIK_TIMEOUT_SCENARIO_DELAY_MS ?? '',
    10,
  );
  return Number.isInteger(value) && value >= 0 && value <= MAX_TIMEOUT_DELAY_MS
    ? value
    : DEFAULT_TIMEOUT_DELAY_MS;
}
