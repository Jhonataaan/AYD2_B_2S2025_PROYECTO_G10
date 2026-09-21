import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
  GatewayTimeoutException,
} from '@nestjs/common';
import {
  fingerprintPayment,
  PAYKLIK_PAYMENT_METHODS,
  PAYKLIK_PAYMENT_STATUSES,
  type CreatePaymentInput,
  type PaginatedPayments,
  type PayklikPaymentMethod,
  type PayklikPaymentRecord,
  type PayklikPaymentStatus,
  type PayklikRefundResult,
  type RefundPaymentInput,
} from './domain/payklik-payment.js';
import { INTERMITTENT_FAILURE_PERIOD } from './domain/payklik-scenario.js';
import { PayklikStoreRepository } from './infrastructure/payklik-store.repository.js';

const MAX_PAGE_SIZE = 100;
const MAX_IDEMPOTENCY_KEY_LENGTH = 200;
const MAX_ORDER_ID_LENGTH = 100;
const MAX_AMOUNT_MINOR = 1_000_000_000_000;

/** Campos que jamás deben llegar a un proveedor de pagos simulado. */
const SENSITIVE_FIELD_PATTERN =
  /^(pan|card_?number|number|cvv|cvc|security_?code|expiry.*|exp_?(month|year))$/i;
const PAYMENT_TOKEN_PATTERN = /^[A-Za-z0-9_-]{4,100}$/;
const PAN_LIKE_PATTERN = /^\d{13,19}$/;

type FaultDecision =
  | { kind: 'FAIL'; code: string; delayMs: number }
  | {
      kind: 'PROCESS';
      rejected: boolean;
      timeoutAfterProcessing: boolean;
      delayMs: number;
    };

@Injectable()
export class PayklikService {
  constructor(private readonly repository: PayklikStoreRepository) {}

  async createPayment(
    rawInput: unknown,
    rawIdempotencyKey: string | undefined,
  ): Promise<PayklikPaymentRecord> {
    this.repository.registerRequest();
    const idempotencyKey = this.validateIdempotencyKey(rawIdempotencyKey);
    const input = this.validatePayment(rawInput);
    const fingerprint = fingerprintPayment(input);
    const existing = this.repository.findPaymentByKey(idempotencyKey);

    if (existing) {
      if (existing.fingerprint !== fingerprint) {
        throw new ConflictException({
          code: 'IDEMPOTENCY_KEY_REUSED',
          message: 'La llave de idempotencia ya se usó con otro cobro.',
        });
      }
      return existing.record;
    }

    const decision = this.decideOutcome(true);
    if (decision.kind === 'FAIL') return this.failAfter(decision);

    // El registro se crea antes de cualquier espera: así la llave queda
    // protegida ante reintentos concurrentes y el pago sigue consultable
    // aunque la respuesta se pierda (TIMEOUT_AFTER_PROCESSING).
    const record = this.repository.createPayment({
      payment: input,
      idempotencyKey,
      fingerprint,
      status: decision.rejected ? 'REJECTED' : 'APPROVED',
      failureCode: decision.rejected ? 'CARD_DECLINED' : null,
    });

    await this.respondAfterProcessing(decision);
    return record;
  }

  getPayment(paymentId: string): PayklikPaymentRecord {
    const stored = this.repository.findPaymentById(paymentId);
    if (!stored) throw this.paymentNotFound();
    return stored.record;
  }

  getPaymentByIdempotencyKey(idempotencyKey: string): PayklikPaymentRecord {
    const stored = this.repository.findPaymentByKey(idempotencyKey);
    if (!stored) throw this.paymentNotFound();
    return stored.record;
  }

  async refundPayment(
    paymentId: string,
    rawInput: unknown,
    rawIdempotencyKey: string | undefined,
  ): Promise<PayklikRefundResult> {
    this.repository.registerRequest();
    const idempotencyKey = this.validateIdempotencyKey(rawIdempotencyKey);
    const input = this.validateRefund(rawInput);
    const stored = this.repository.findPaymentById(paymentId);
    if (!stored) throw this.paymentNotFound();

    const existing = this.repository.findRefundByKey(idempotencyKey);
    if (existing) {
      if (
        existing.paymentId !== paymentId ||
        (input.amountMinor !== undefined &&
          existing.refund.amountMinor !== input.amountMinor)
      ) {
        throw new ConflictException({
          code: 'IDEMPOTENCY_KEY_REUSED',
          message: 'La llave de idempotencia ya se usó con otro reembolso.',
        });
      }
      return this.repository.buildRefundResult(stored.record, existing.refund);
    }

    const { record } = stored;
    if (record.status === 'REJECTED') {
      throw new ConflictException({
        code: 'PAYMENT_NOT_REFUNDABLE',
        message: 'Un pago rechazado no puede reembolsarse.',
      });
    }
    const remainingAmountMinor =
      record.amountMinor - record.refundedAmountMinor;
    if (remainingAmountMinor <= 0) {
      throw new ConflictException({
        code: 'PAYMENT_ALREADY_REFUNDED',
        message: 'El pago ya fue reembolsado por completo.',
      });
    }
    if (input.currency !== undefined && input.currency !== record.currency) {
      throw new BadRequestException({
        code: 'CURRENCY_MISMATCH',
        message: 'La moneda del reembolso debe coincidir con la del pago.',
      });
    }
    const amountMinor = input.amountMinor ?? remainingAmountMinor;
    if (amountMinor > remainingAmountMinor) {
      throw new UnprocessableEntityException({
        code: 'REFUND_EXCEEDS_PAYMENT',
        message: 'El reembolso excede el saldo disponible del pago.',
      });
    }

    const decision = this.decideOutcome(false);
    if (decision.kind === 'FAIL') return this.failAfter(decision);

    const result = this.repository.createRefund({
      paymentId,
      idempotencyKey,
      amountMinor,
      currency: record.currency,
    });

    await this.respondAfterProcessing(decision);
    return result;
  }

  listPayments(query: {
    status?: string;
    page?: string;
    limit?: string;
  }): PaginatedPayments {
    const status =
      query.status === undefined
        ? undefined
        : this.validateStatus(query.status);
    const page = this.parsePositiveInteger(query.page, 'page', 1, 1_000_000);
    const limit = this.parsePositiveInteger(
      query.limit,
      'limit',
      20,
      MAX_PAGE_SIZE,
    );
    const { data, total } = this.repository.listPayments({
      status,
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

  /**
   * Decide, sin esperas intermedias, qué hará el escenario activo con la
   * solicitud. `REJECTED` solo aplica a cobros; los reembolsos lo ignoran.
   */
  private decideOutcome(isCharge: boolean): FaultDecision {
    const scenario = this.repository.getScenario();

    switch (scenario.scenario) {
      case 'HTTP_500':
        return { kind: 'FAIL', code: 'PROVIDER_HTTP_500', delayMs: 0 };
      case 'TIMEOUT_BEFORE_PROCESSING':
        return {
          kind: 'FAIL',
          code: 'PROVIDER_TIMEOUT',
          delayMs: scenario.delayMs,
        };
      case 'FAIL_FIRST_N':
        if (this.repository.consumePlannedFailure()) {
          return { kind: 'FAIL', code: 'TRANSIENT_FAILURE', delayMs: 0 };
        }
        break;
      case 'INTERMITTENT_FAILURE':
        if (scenario.requestCount % INTERMITTENT_FAILURE_PERIOD === 0) {
          return { kind: 'FAIL', code: 'TRANSIENT_FAILURE', delayMs: 0 };
        }
        break;
      case 'REJECTED':
      case 'TIMEOUT_AFTER_PROCESSING':
      case 'SUCCESS':
        break;
    }

    return {
      kind: 'PROCESS',
      rejected: isCharge && scenario.scenario === 'REJECTED',
      timeoutAfterProcessing: scenario.scenario === 'TIMEOUT_AFTER_PROCESSING',
      delayMs: scenario.delayMs,
    };
  }

  private async failAfter(
    decision: Extract<FaultDecision, { kind: 'FAIL' }>,
  ): Promise<never> {
    if (decision.delayMs > 0) await sleep(decision.delayMs);
    return this.throwSimulatedFailure(decision.code);
  }

  /** Aplica la latencia base y, si corresponde, simula la respuesta perdida. */
  private async respondAfterProcessing(
    decision: Extract<FaultDecision, { kind: 'PROCESS' }>,
  ): Promise<void> {
    const baseLatencyMs = getBaseLatencyMs();
    if (baseLatencyMs > 0) await sleep(baseLatencyMs);

    if (decision.timeoutAfterProcessing) {
      if (decision.delayMs > 0) await sleep(decision.delayMs);
      this.throwSimulatedFailure('PROVIDER_TIMEOUT');
    }
  }

  private validatePayment(rawInput: unknown): CreatePaymentInput {
    if (!rawInput || typeof rawInput !== 'object' || Array.isArray(rawInput)) {
      throw new BadRequestException('El cuerpo debe ser un objeto de pago.');
    }

    const input = rawInput as Record<string, unknown>;
    for (const key of Object.keys(input)) {
      if (SENSITIVE_FIELD_PATTERN.test(key)) {
        throw new BadRequestException({
          code: 'SENSITIVE_DATA_NOT_ALLOWED',
          message:
            'No se aceptan datos de tarjeta (PAN, CVV o vencimiento); use paymentToken.',
        });
      }
    }
    const unknownKeys = Object.keys(input).filter(
      (key) => !['orderId', 'amount', 'method', 'paymentToken'].includes(key),
    );
    if (unknownKeys.length > 0) {
      throw new BadRequestException(
        `Campos no permitidos: ${unknownKeys.join(', ')}.`,
      );
    }

    if (
      typeof input.orderId !== 'string' ||
      !input.orderId.trim() ||
      input.orderId.length > MAX_ORDER_ID_LENGTH
    ) {
      throw new BadRequestException('orderId es requerido (máximo 100).');
    }
    const { amountMinor, currency } = this.validateMoney(input.amount);
    if (
      typeof input.method !== 'string' ||
      !PAYKLIK_PAYMENT_METHODS.includes(input.method as PayklikPaymentMethod)
    ) {
      throw new BadRequestException({
        code: 'UNSUPPORTED_PAYMENT_METHOD',
        message: `PayKlik solo procesa: ${PAYKLIK_PAYMENT_METHODS.join(', ')}.`,
      });
    }
    if (
      typeof input.paymentToken !== 'string' ||
      !PAYMENT_TOKEN_PATTERN.test(input.paymentToken) ||
      PAN_LIKE_PATTERN.test(input.paymentToken)
    ) {
      throw new BadRequestException({
        code: 'INVALID_PAYMENT_TOKEN',
        message:
          'paymentToken debe ser un alias de 4 a 100 caracteres y no puede ser un número de tarjeta.',
      });
    }

    return {
      orderId: input.orderId.trim(),
      amountMinor,
      currency,
      method: input.method as PayklikPaymentMethod,
      paymentToken: input.paymentToken,
    };
  }

  private validateRefund(rawInput: unknown): RefundPaymentInput {
    if (rawInput === undefined || rawInput === null) return {};
    if (typeof rawInput !== 'object' || Array.isArray(rawInput)) {
      throw new BadRequestException(
        'El cuerpo debe ser un objeto de reembolso.',
      );
    }

    const input = rawInput as Record<string, unknown>;
    const unknownKeys = Object.keys(input).filter((key) => key !== 'amount');
    if (unknownKeys.length > 0) {
      throw new BadRequestException(
        `Campos no permitidos: ${unknownKeys.join(', ')}.`,
      );
    }
    if (input.amount === undefined) return {};

    return this.validateMoney(input.amount);
  }

  private validateMoney(value: unknown): {
    amountMinor: number;
    currency: string;
  } {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new BadRequestException(
        'amount debe ser un objeto con amountMinor y currency.',
      );
    }

    const money = value as Record<string, unknown>;
    if (
      typeof money.amountMinor !== 'number' ||
      !Number.isSafeInteger(money.amountMinor) ||
      money.amountMinor < 1 ||
      money.amountMinor > MAX_AMOUNT_MINOR
    ) {
      throw new BadRequestException(
        'amount.amountMinor debe ser un entero positivo en unidades menores.',
      );
    }
    if (
      typeof money.currency !== 'string' ||
      !/^[A-Z]{3}$/.test(money.currency)
    ) {
      throw new BadRequestException(
        'amount.currency debe ser un código ISO de tres letras mayúsculas.',
      );
    }

    return { amountMinor: money.amountMinor, currency: money.currency };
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

  private validateStatus(value: string): PayklikPaymentStatus {
    if (!PAYKLIK_PAYMENT_STATUSES.includes(value as PayklikPaymentStatus)) {
      throw new BadRequestException(
        `status debe ser uno de: ${PAYKLIK_PAYMENT_STATUSES.join(', ')}.`,
      );
    }
    return value as PayklikPaymentStatus;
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

  private paymentNotFound(): NotFoundException {
    return new NotFoundException({
      code: 'PAYMENT_NOT_FOUND',
      message: 'El pago solicitado no existe.',
    });
  }

  private throwSimulatedFailure(errorCode: string): never {
    switch (errorCode) {
      case 'PROVIDER_HTTP_500':
        throw new InternalServerErrorException({
          code: errorCode,
          message: 'Fallo simulado de la pasarela de pagos.',
        });
      case 'PROVIDER_TIMEOUT':
        throw new GatewayTimeoutException({
          code: errorCode,
          message: 'Tiempo de espera agotado en la pasarela simulada.',
        });
      case 'TRANSIENT_FAILURE':
        throw new ServiceUnavailableException({
          code: errorCode,
          message: 'Fallo transitorio simulado de la pasarela.',
        });
      default:
        throw new InternalServerErrorException(
          'El simulador generó un fallo sin código reconocido.',
        );
    }
  }
}

/** Latencia base opcional (p. ej. 800 ms) para acercar el simulador al proveedor real. */
function getBaseLatencyMs(): number {
  const value = Number.parseInt(process.env.PAYKLIK_BASE_LATENCY_MS ?? '', 10);
  return Number.isInteger(value) && value > 0 && value <= 60_000 ? value : 0;
}

function sleep(delayMs: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, delayMs));
}
