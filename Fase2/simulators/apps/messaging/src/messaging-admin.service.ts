import { BadRequestException, Injectable } from '@nestjs/common';
import {
  MESSAGING_CHANNELS,
  type MessagingChannel,
} from './domain/messaging-message.js';
import {
  MESSAGING_SCENARIOS,
  type MessagingScenarioState,
  type MessagingScenarioType,
} from './domain/messaging-scenario.js';
import { MessagingStoreRepository } from './infrastructure/messaging-store.repository.js';

const MAX_TIMEOUT_DELAY_MS = 60_000;

@Injectable()
export class MessagingAdminService {
  constructor(private readonly repository: MessagingStoreRepository) {}

  getScenario(rawChannel: string | undefined): MessagingScenarioState {
    const channel = this.validateChannel(rawChannel);
    return this.repository.getScenario(channel);
  }

  setScenario(rawInput: unknown): MessagingScenarioState {
    if (!rawInput || typeof rawInput !== 'object' || Array.isArray(rawInput)) {
      throw new BadRequestException(
        'El cuerpo debe ser un objeto de escenario.',
      );
    }

    const input = rawInput as Record<string, unknown>;
    const channel = this.validateChannel(input.channel);
    if (
      typeof input.scenario !== 'string' ||
      !MESSAGING_SCENARIOS.includes(input.scenario as MessagingScenarioType)
    ) {
      throw new BadRequestException(
        `scenario debe ser uno de: ${MESSAGING_SCENARIOS.join(', ')}.`,
      );
    }

    const scenario = input.scenario as MessagingScenarioType;
    const failFirstN = input.failFirstN;
    const rawDelayMs = input.delayMs;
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

    if (scenario === 'TIMEOUT') {
      if (
        rawDelayMs !== undefined &&
        (typeof rawDelayMs !== 'number' ||
          !Number.isInteger(rawDelayMs) ||
          rawDelayMs < 0 ||
          rawDelayMs > MAX_TIMEOUT_DELAY_MS)
      ) {
        throw new BadRequestException(
          'delayMs debe ser un entero entre 0 y 60000.',
        );
      }
    } else if (rawDelayMs !== undefined) {
      throw new BadRequestException(
        'delayMs solo se permite con el escenario TIMEOUT.',
      );
    }

    const state: MessagingScenarioState = {
      channel,
      scenario,
      remainingFailures:
        scenario === 'FAIL_FIRST_N' ? (failFirstN as number) : 0,
      delayMs:
        scenario === 'TIMEOUT'
          ? ((rawDelayMs as number | undefined) ??
            getDefaultTimeoutScenarioDelayMs())
          : 0,
      updatedAt: new Date().toISOString(),
    };
    this.repository.setScenario(state);
    return state;
  }

  reset(rawInput?: unknown): { channel?: MessagingChannel; reset: true } {
    if (
      rawInput !== undefined &&
      rawInput !== null &&
      (typeof rawInput !== 'object' || Array.isArray(rawInput))
    ) {
      throw new BadRequestException('El cuerpo de reset debe ser un objeto.');
    }

    const rawChannel = (rawInput as Record<string, unknown> | undefined)
      ?.channel;
    const channel =
      rawChannel === undefined ? undefined : this.validateChannel(rawChannel);
    this.repository.reset(channel);
    return channel ? { channel, reset: true } : { reset: true };
  }

  private validateChannel(value: unknown): MessagingChannel {
    if (
      typeof value !== 'string' ||
      !MESSAGING_CHANNELS.includes(value as MessagingChannel)
    ) {
      throw new BadRequestException(
        `channel debe ser uno de: ${MESSAGING_CHANNELS.join(', ')}.`,
      );
    }
    return value as MessagingChannel;
  }
}

function getDefaultTimeoutScenarioDelayMs(): number {
  const value = Number.parseInt(
    process.env.MESSAGING_TIMEOUT_SCENARIO_DELAY_MS ?? '',
    10,
  );
  return Number.isInteger(value) && value >= 0 && value <= MAX_TIMEOUT_DELAY_MS
    ? value
    : 5000;
}
