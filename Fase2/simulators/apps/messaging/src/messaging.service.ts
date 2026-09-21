import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  RequestTimeoutException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  fingerprintMessage,
  MESSAGING_CHANNELS,
  type MessagingChannel,
  type MessagingMessageRecord,
  type PaginatedMessages,
  type SendMessageInput,
} from './domain/messaging-message.js';
import type { MessagingScenarioType } from './domain/messaging-scenario.js';
import { MessagingStoreRepository } from './infrastructure/messaging-store.repository.js';

const MAX_PAGE_SIZE = 100;
const MAX_IDEMPOTENCY_KEY_LENGTH = 200;

@Injectable()
export class MessagingService {
  constructor(private readonly repository: MessagingStoreRepository) {}

  async sendMessage(
    rawInput: unknown,
    rawIdempotencyKey: string | undefined,
  ): Promise<MessagingMessageRecord> {
    const input = this.validateMessage(rawInput);
    const idempotencyKey = this.validateIdempotencyKey(rawIdempotencyKey);
    const fingerprint = fingerprintMessage(input);
    const existing = this.repository.findMessage(idempotencyKey);

    if (existing) {
      if (existing.fingerprint !== fingerprint) {
        throw new ConflictException({
          code: 'IDEMPOTENCY_KEY_REUSED',
          message: 'La llave de idempotencia ya se usó con otro mensaje.',
        });
      }
      if (existing.record.status === 'SENT') return existing.record;
    }

    const scenario = this.repository.getScenario(input.channel);
    if (scenario.scenario === 'TIMEOUT' && scenario.delayMs > 0) {
      await sleep(scenario.delayMs);
    }
    const errorCode = this.getFailureCode(scenario.scenario);
    const shouldFail =
      scenario.scenario === 'FAIL_FIRST_N'
        ? this.repository.consumePlannedFailure(input.channel)
        : errorCode !== null;

    if (shouldFail) {
      const simulatedErrorCode =
        scenario.scenario === 'FAIL_FIRST_N' ? 'TRANSIENT_FAILURE' : errorCode;
      const attempt = this.repository.recordAttempt({
        channel: input.channel,
        template: input.template,
        idempotencyKey,
        fingerprint,
        errorCode: simulatedErrorCode,
      });
      this.throwSimulatedFailure(attempt.sanitizedErrors.at(-1) ?? null);
    }

    return this.repository.recordAttempt({
      channel: input.channel,
      template: input.template,
      idempotencyKey,
      fingerprint,
      errorCode: null,
    });
  }

  listMessages(query: {
    channel?: string;
    page?: string;
    limit?: string;
  }): PaginatedMessages {
    const channel =
      query.channel === undefined
        ? undefined
        : this.validateChannel(query.channel);
    const page = this.parsePositiveInteger(query.page, 'page', 1, 1_000_000);
    const limit = this.parsePositiveInteger(
      query.limit,
      'limit',
      20,
      MAX_PAGE_SIZE,
    );
    const { data, total } = this.repository.listMessages({
      channel,
      page,
      limit,
    });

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

  private validateMessage(rawInput: unknown): SendMessageInput {
    if (!rawInput || typeof rawInput !== 'object' || Array.isArray(rawInput)) {
      throw new BadRequestException('El cuerpo debe ser un objeto de mensaje.');
    }

    const input = rawInput as Record<string, unknown>;
    const channel = this.validateChannel(input.channel);
    if (typeof input.recipient !== 'string' || !input.recipient.trim()) {
      throw new BadRequestException('recipient es requerido.');
    }
    if (typeof input.template !== 'string' || !input.template.trim()) {
      throw new BadRequestException('template es requerido.');
    }

    const rawVariables = input.variables ?? {};
    if (
      typeof rawVariables !== 'object' ||
      rawVariables === null ||
      Array.isArray(rawVariables) ||
      Object.values(rawVariables).some((value) => typeof value !== 'string')
    ) {
      throw new BadRequestException('variables debe ser un objeto de texto.');
    }

    return {
      channel,
      recipient: input.recipient.trim(),
      template: input.template.trim(),
      variables: rawVariables as Record<string, string>,
    };
  }

  private validateIdempotencyKey(value: string | undefined): string {
    const key = value?.trim();
    if (!key) {
      throw new BadRequestException(
        'El encabezado Idempotency-Key es requerido.',
      );
    }
    if (key.length > MAX_IDEMPOTENCY_KEY_LENGTH) {
      throw new BadRequestException(
        'Idempotency-Key excede el máximo de 200 caracteres.',
      );
    }
    return key;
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

  private parsePositiveInteger(
    value: string | undefined,
    field: string,
    fallback: number,
    maximum: number,
  ): number {
    if (value === undefined) return fallback;
    if (!/^\d+$/.test(value)) {
      throw new BadRequestException(`${field} debe ser un entero positivo.`);
    }
    const parsed = Number(value);
    if (parsed < 1 || parsed > maximum) {
      throw new BadRequestException(
        `${field} debe estar entre 1 y ${maximum}.`,
      );
    }
    return parsed;
  }

  private getFailureCode(scenario: MessagingScenarioType): string | null {
    switch (scenario) {
      case 'HTTP_500':
        return 'PROVIDER_HTTP_500';
      case 'TIMEOUT':
        return 'PROVIDER_TIMEOUT';
      case 'CHANNEL_DOWN':
        return 'CHANNEL_UNAVAILABLE';
      case 'FAIL_FIRST_N':
      case 'SUCCESS':
        return null;
    }
  }

  private throwSimulatedFailure(errorCode: string | null): never {
    switch (errorCode) {
      case 'PROVIDER_HTTP_500':
        throw new InternalServerErrorException({
          code: errorCode,
          message: 'Fallo simulado del proveedor de mensajería.',
        });
      case 'PROVIDER_TIMEOUT':
        throw new RequestTimeoutException({
          code: errorCode,
          message: 'Tiempo de espera agotado en el proveedor simulado.',
        });
      case 'CHANNEL_UNAVAILABLE':
        throw new ServiceUnavailableException({
          code: errorCode,
          message: 'El canal simulado no está disponible.',
        });
      case 'TRANSIENT_FAILURE':
        throw new ServiceUnavailableException({
          code: errorCode,
          message: 'Fallo transitorio simulado del proveedor.',
        });
      default:
        throw new InternalServerErrorException(
          'El simulador generó un fallo sin código reconocido.',
        );
    }
  }
}

function sleep(delayMs: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, delayMs));
}
