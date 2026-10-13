import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { fetchSimulator } from '@sgo/platform';
import {
  PaymentProviderError,
  type CreateProviderPaymentRequest,
  type PaymentProviderContext,
  type PaymentProviderPort,
  type PaymentProviderQueryContext,
  type PaymentProviderStatus,
  type ProviderPayment,
  type ProviderRefund,
  type ProviderRefundResult,
  type RefundProviderPaymentRequest,
} from '@sgo/contracts';

const DEFAULT_BASE_URL = 'http://payklik:3000';
const DEFAULT_API_KEY = 'payklik-demo-key';
const DEFAULT_TIMEOUT_MS = 5_000;
const PROVIDER_STATUSES: readonly string[] = [
  'APPROVED',
  'REJECTED',
  'REFUNDED',
];
const PROVIDER_CODE_PATTERN = /^[A-Z][A-Z0-9_]{1,59}$/;

interface RequestOptions {
  body?: unknown;
  idempotencyKey?: string;
  correlationId: string;
  signal?: AbortSignal;
  /** Si es `true`, un 404 se traduce en `null` en lugar de error. */
  allowNotFound?: boolean;
}

/** Adaptador HTTP de PayKlik: traduce el contrato REST del proveedor al puerto de SGO-Logic. */
@Injectable()
export class PayklikHttpAdapter implements PaymentProviderPort {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly timeoutMs: number;

  constructor(config: ConfigService) {
    this.baseUrl = config
      .get<string>('PAYKLIK_BASE_URL', DEFAULT_BASE_URL)
      .replace(/\/$/, '');
    this.apiKey = config.get<string>('PAYKLIK_API_KEY', DEFAULT_API_KEY);
    this.timeoutMs = config.get<number>(
      'PAYKLIK_REQUEST_TIMEOUT_MS',
      DEFAULT_TIMEOUT_MS,
    );
  }

  async createPayment(
    request: CreateProviderPaymentRequest,
    context: PaymentProviderContext,
  ): Promise<ProviderPayment> {
    const body = await this.request('POST', '/payments', {
      body: {
        orderId: request.orderId,
        amount: request.amount,
        method: request.method,
        paymentToken: request.paymentToken,
      },
      idempotencyKey: context.idempotencyKey,
      correlationId: context.correlationId,
      signal: context.signal,
    });

    const payment = toProviderPayment(body);
    if (payment.idempotencyKey !== context.idempotencyKey) {
      throw new PaymentProviderError('PROVIDER_INVALID_RESPONSE');
    }
    return payment;
  }

  async getPayment(
    paymentId: string,
    context: PaymentProviderQueryContext,
  ): Promise<ProviderPayment> {
    const body = await this.request(
      'GET',
      `/payments/${encodeURIComponent(paymentId)}`,
      { correlationId: context.correlationId, signal: context.signal },
    );
    return toProviderPayment(body);
  }

  async findPaymentByIdempotencyKey(
    idempotencyKey: string,
    context: PaymentProviderQueryContext,
  ): Promise<ProviderPayment | null> {
    const body = await this.request(
      'GET',
      `/payments/by-idempotency-key/${encodeURIComponent(idempotencyKey)}`,
      {
        correlationId: context.correlationId,
        signal: context.signal,
        allowNotFound: true,
      },
    );
    return body === null ? null : toProviderPayment(body);
  }

  async refundPayment(
    paymentId: string,
    request: RefundProviderPaymentRequest,
    context: PaymentProviderContext,
  ): Promise<ProviderRefundResult> {
    const body = await this.request(
      'POST',
      `/payments/${encodeURIComponent(paymentId)}/refunds`,
      {
        body: request.amount ? { amount: request.amount } : {},
        idempotencyKey: context.idempotencyKey,
        correlationId: context.correlationId,
        signal: context.signal,
      },
    );

    const result = toRefundResult(body);
    if (result.paymentId !== paymentId) {
      throw new PaymentProviderError('PROVIDER_INVALID_RESPONSE');
    }
    return result;
  }

  private async request(
    method: 'GET' | 'POST',
    path: string,
    options: RequestOptions,
  ): Promise<unknown> {
    if (options.signal?.aborted) {
      throw new PaymentProviderError('PROVIDER_UNAVAILABLE');
    }

    const controller = new AbortController();
    let timedOut = false;
    const timeout = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.timeoutMs);
    const forwardCancellation = () => controller.abort();
    options.signal?.addEventListener('abort', forwardCancellation, {
      once: true,
    });

    try {
      const headers: Record<string, string> = {
        authorization: `Bearer ${this.apiKey}`,
        'x-correlation-id': options.correlationId,
      };
      if (options.body !== undefined)
        headers['content-type'] = 'application/json';
      if (options.idempotencyKey) {
        headers['idempotency-key'] = options.idempotencyKey;
      }

      const init: RequestInit = {
        method,
        headers,
        signal: controller.signal,
      };
      if (options.body !== undefined) init.body = JSON.stringify(options.body);

      const response = await fetchSimulator(`${this.baseUrl}${path}`, init);

      if (!response.ok) {
        if (response.status === 404 && options.allowNotFound) return null;
        throw await toProviderError(response);
      }

      try {
        return await response.json();
      } catch {
        throw new PaymentProviderError('PROVIDER_INVALID_RESPONSE');
      }
    } catch (error) {
      if (error instanceof PaymentProviderError) throw error;
      if (options.signal?.aborted) {
        throw new PaymentProviderError('PROVIDER_UNAVAILABLE');
      }
      if (timedOut) throw new PaymentProviderError('PROVIDER_TIMEOUT');
      throw new PaymentProviderError('PROVIDER_UNAVAILABLE');
    } finally {
      clearTimeout(timeout);
      options.signal?.removeEventListener('abort', forwardCancellation);
    }
  }
}

async function toProviderError(
  response: Response,
): Promise<PaymentProviderError> {
  const providerCode = await readProviderCode(response);

  if (response.status === 401 || response.status === 403) {
    return new PaymentProviderError('PROVIDER_UNAUTHORIZED', providerCode);
  }
  if (response.status === 404) {
    return new PaymentProviderError('PROVIDER_NOT_FOUND', providerCode);
  }
  if (response.status === 408 || response.status === 504) {
    return new PaymentProviderError('PROVIDER_TIMEOUT', providerCode);
  }
  if (response.status === 429 || response.status >= 500) {
    return new PaymentProviderError('PROVIDER_UNAVAILABLE', providerCode);
  }
  if (providerCode === 'IDEMPOTENCY_KEY_REUSED') {
    return new PaymentProviderError(
      'PROVIDER_IDEMPOTENCY_CONFLICT',
      providerCode,
    );
  }
  return new PaymentProviderError('PROVIDER_REJECTED_REQUEST', providerCode);
}

/** Solo se conserva un código en mayúsculas; nunca el texto libre de la respuesta. */
async function readProviderCode(
  response: Response,
): Promise<string | undefined> {
  try {
    const body: unknown = await response.json();
    if (!isRecord(body)) return undefined;
    const code = isRecord(body.message) ? body.message.code : body.code;
    return typeof code === 'string' && PROVIDER_CODE_PATTERN.test(code)
      ? code
      : undefined;
  } catch {
    return undefined;
  }
}

function toProviderPayment(value: unknown): ProviderPayment {
  if (
    !isRecord(value) ||
    !isNonEmptyString(value.paymentId) ||
    !isNonEmptyString(value.reference) ||
    !isNonEmptyString(value.idempotencyKey) ||
    !isNonEmptyString(value.orderId) ||
    !isNonEmptyString(value.currency) ||
    !isMinorAmount(value.amountMinor) ||
    !isMinorAmount(value.refundedAmountMinor, true) ||
    !PROVIDER_STATUSES.includes(value.status as string) ||
    !Array.isArray(value.refunds) ||
    !isNonEmptyString(value.createdAt) ||
    !isNonEmptyString(value.updatedAt)
  ) {
    throw new PaymentProviderError('PROVIDER_INVALID_RESPONSE');
  }

  return {
    paymentId: value.paymentId,
    reference: value.reference,
    authorizationCode:
      typeof value.authorizationCode === 'string'
        ? value.authorizationCode
        : null,
    idempotencyKey: value.idempotencyKey,
    orderId: value.orderId,
    amount: { amountMinor: value.amountMinor, currency: value.currency },
    status: value.status as PaymentProviderStatus,
    failureCode:
      typeof value.failureCode === 'string' ? value.failureCode : null,
    refundedAmountMinor: value.refundedAmountMinor,
    refunds: value.refunds.map(toProviderRefund),
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  };
}

function toProviderRefund(value: unknown): ProviderRefund {
  if (
    !isRecord(value) ||
    !isNonEmptyString(value.refundId) ||
    !isNonEmptyString(value.reference) ||
    !isNonEmptyString(value.currency) ||
    !isMinorAmount(value.amountMinor) ||
    !isNonEmptyString(value.createdAt)
  ) {
    throw new PaymentProviderError('PROVIDER_INVALID_RESPONSE');
  }

  return {
    refundId: value.refundId,
    reference: value.reference,
    amount: { amountMinor: value.amountMinor, currency: value.currency },
    createdAt: value.createdAt,
  };
}

function toRefundResult(value: unknown): ProviderRefundResult {
  if (
    !isRecord(value) ||
    !isNonEmptyString(value.paymentId) ||
    !PROVIDER_STATUSES.includes(value.paymentStatus as string) ||
    !isMinorAmount(value.refundedAmountMinor, true) ||
    !isMinorAmount(value.remainingAmountMinor, true)
  ) {
    throw new PaymentProviderError('PROVIDER_INVALID_RESPONSE');
  }

  return {
    refund: toProviderRefund(value.refund),
    paymentId: value.paymentId,
    paymentStatus: value.paymentStatus as PaymentProviderStatus,
    refundedAmountMinor: value.refundedAmountMinor,
    remainingAmountMinor: value.remainingAmountMinor,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function isMinorAmount(value: unknown, allowZero = false): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    (allowZero ? value >= 0 : value > 0)
  );
}
