import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  PAYMENT_PROVIDER_PORT,
  PaymentProviderError,
  type AuthUserContext,
  type CreatePaymentRequestDto,
  type OperationContext,
  type OrderDto,
  type PaymentDto,
  type PaymentProviderPort,
  type PaymentStatus,
  type ProviderPayment,
  type RefundPaymentRequestDto,
} from '@sgo/contracts';
import {
  ORDER_USE_CASES,
  type OrderUseCases,
} from '../../orders/application/ports/order-use-cases.port.js';
import {
  fingerprintPaymentRequest,
  toPaymentDto,
  type PaymentRecord,
} from '../domain/payment.js';
import {
  ActivePaymentExistsError,
  PAYMENTS_REPOSITORY,
  PaymentIdempotencyConflictError,
  PaymentStateConflictError,
  type PaymentsRepositoryPort,
  type ResolveChargeInput,
  type ResolveRefundInput,
} from './ports/payments-repository.port.js';
import type { PaymentUseCases } from './ports/payment-use-cases.port.js';

const STAFF_ROLES: readonly string[] = ['FINANCE', 'ADMIN', 'CALL_CENTER'];
const FINANCE_ROLES: readonly string[] = ['FINANCE', 'ADMIN'];

/** Fallos tras los cuales el cobro pudo haberse procesado: nunca se marcan como rechazados. */
const UNKNOWN_OUTCOME_CODES: readonly string[] = [
  'PROVIDER_TIMEOUT',
  'PROVIDER_UNAVAILABLE',
  'PROVIDER_INVALID_RESPONSE',
  'UNEXPECTED_ERROR',
];

const ACTIVE_PAYMENT_MESSAGES: Partial<Record<PaymentStatus, string>> = {
  PENDING: 'Ya existe un pago en proceso para esta orden.',
  UNKNOWN:
    'El pago anterior está en verificación; no se permiten nuevos intentos hasta conocer su resultado.',
  APPROVED: 'La orden ya tiene un pago aprobado.',
  REFUND_PENDING: 'El pago de esta orden tiene un reembolso en proceso.',
};

@Injectable()
export class PaymentsService implements PaymentUseCases {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    @Inject(PAYMENTS_REPOSITORY)
    private readonly repository: PaymentsRepositoryPort,
    @Inject(PAYMENT_PROVIDER_PORT)
    private readonly provider: PaymentProviderPort,
    @Inject(ORDER_USE_CASES) private readonly orders: OrderUseCases,
  ) {}

  async createPayment(
    orderId: string,
    request: CreatePaymentRequestDto,
    user: AuthUserContext,
    context: OperationContext,
  ): Promise<PaymentDto> {
    const idempotencyKey = this.requireIdempotencyKey(context);
    // El MVP procesa solo tarjetas a través de PayKlik; los demás medios no están habilitados.
    if (request.method !== 'CARD') {
      throw new BadRequestException(
        'Este medio de pago aún no está disponible. Paga con tarjeta.',
      );
    }

    // Valida existencia y propiedad de la orden; el monto se toma de ella.
    const order = await this.orders.getOrderById(orderId, user);
    const paymentToken = request.paymentToken as string;
    const fingerprint = fingerprintPaymentRequest({
      orderId: order.id,
      method: request.method,
      amount: order.total,
      paymentToken,
    });

    const existing = await this.repository.findByIdempotencyKey(idempotencyKey);
    if (existing) {
      return this.replay(existing, order, fingerprint, user, context);
    }

    if (order.status !== 'PENDING_PAYMENT') {
      throw new ConflictException(
        `La orden no admite pagos en su estado actual (${order.status}).`,
      );
    }
    const active = await this.repository.findActiveByOrderId(order.id);
    if (active) {
      // Doble envío simultáneo: la búsqueda por llave pudo leer antes de que el
      // primero confirmara. Si el pago activo es de esta llave, es su replay.
      if (active.idempotencyKey === idempotencyKey) {
        return this.replay(active, order, fingerprint, user, context);
      }
      throw this.activePaymentConflict(active.status);
    }

    const paymentId = randomUUID();
    let created: Awaited<
      ReturnType<PaymentsRepositoryPort['createPaymentWithAttempt']>
    >;
    try {
      created = await this.repository.createPaymentWithAttempt({
        paymentId,
        attemptId: randomUUID(),
        orderId: order.id,
        customerId: order.customerId,
        channel: user.channel,
        method: request.method,
        amountMinor: order.total.amountMinor,
        currency: order.total.currency,
        idempotencyKey,
        requestFingerprint: fingerprint,
        paymentToken,
        providerIdempotencyKey: `payment:${paymentId}`,
        actorId: user.id,
        correlationId: context.correlationId,
      });
    } catch (error) {
      if (error instanceof PaymentIdempotencyConflictError) {
        // Doble envío simultáneo: gana el primero y el segundo recibe su resultado.
        const winner =
          await this.repository.findByIdempotencyKey(idempotencyKey);
        if (winner)
          return this.replay(winner, order, fingerprint, user, context);
      }
      if (error instanceof ActivePaymentExistsError) {
        // El ganador pudo confirmar entre la búsqueda y la inserción.
        const winner =
          await this.repository.findByIdempotencyKey(idempotencyKey);
        if (winner)
          return this.replay(winner, order, fingerprint, user, context);
        throw new ConflictException(ACTIVE_PAYMENT_MESSAGES.PENDING);
      }
      throw error;
    }

    return this.chargeWithProvider(
      created.payment,
      created.attempt,
      order,
      user,
      context,
    );
  }

  async listOrderPayments(
    orderId: string,
    user: AuthUserContext,
    context: OperationContext,
  ): Promise<PaymentDto[]> {
    let order: OrderDto | null = null;
    if (user.roles.includes('CLIENT')) {
      order = await this.orders.getOrderById(orderId, user);
    } else if (!hasAnyRole(user, STAFF_ROLES)) {
      throw new ForbiddenException('No tiene permisos para consultar pagos.');
    }

    const records = await this.repository.listByOrderId(order?.id ?? orderId);
    if (order) {
      for (const record of records) {
        await this.convergeOrder(record, order, user, context);
      }
    }
    return records.map((record) => toPaymentDto(record));
  }

  async getPayment(
    paymentId: string,
    user: AuthUserContext,
  ): Promise<PaymentDto> {
    const record = await this.repository.findById(paymentId);
    if (!record) throw this.paymentNotFound();

    if (!hasAnyRole(user, STAFF_ROLES) && record.customerId !== user.id) {
      throw new ForbiddenException(
        'No tiene permisos para consultar este pago.',
      );
    }

    return toPaymentDto(
      record,
      hasAnyRole(user, FINANCE_ROLES)
        ? await this.repository.listAttempts(record.id)
        : undefined,
    );
  }

  async refundPayment(
    paymentId: string,
    request: RefundPaymentRequestDto,
    user: AuthUserContext,
    context: OperationContext,
  ): Promise<PaymentDto> {
    const operationKey = this.requireIdempotencyKey(context);
    const payment = await this.repository.findById(paymentId);
    if (!payment) throw this.paymentNotFound();
    if (!payment.providerPaymentId) {
      throw new ConflictException(
        'El pago no fue procesado por la pasarela y no admite reembolso.',
      );
    }

    const previous = await this.repository.findLatestRefundAttempt(
      payment.id,
      operationKey,
    );
    let amountMinor: number;
    if (previous) {
      if (
        request.amountMinor !== undefined &&
        request.amountMinor !== previous.amountMinor
      ) {
        throw new ConflictException(
          'La llave de idempotencia ya se usó con otro reembolso.',
        );
      }
      // Un reembolso ya resuelto o en curso devuelve su estado sin llamar a la pasarela.
      if (previous.status !== 'UNKNOWN') {
        return this.refundResult(payment);
      }
      amountMinor = previous.amountMinor;
    } else {
      if (payment.status !== 'APPROVED') {
        throw new ConflictException(
          payment.status === 'REFUNDED'
            ? 'El pago ya fue reembolsado por completo.'
            : `El pago no admite reembolsos en su estado actual (${payment.status}).`,
        );
      }
      const remaining = payment.amountMinor - payment.refundedAmountMinor;
      amountMinor = request.amountMinor ?? remaining;
      if (amountMinor > remaining) {
        throw new UnprocessableEntityException(
          'El reembolso excede el saldo disponible del pago.',
        );
      }
    }

    let started: Awaited<ReturnType<PaymentsRepositoryPort['startRefund']>>;
    try {
      started = await this.repository.startRefund({
        paymentId: payment.id,
        attemptId: randomUUID(),
        operationKey,
        providerIdempotencyKey: `refund:${payment.id}:${operationKey}`,
        amountMinor,
        currency: payment.currency,
        actorId: user.id,
        channel: user.channel,
        correlationId: context.correlationId,
      });
    } catch (error) {
      if (error instanceof PaymentStateConflictError) {
        throw new ConflictException(error.message);
      }
      throw error;
    }

    let resolution: ResolveRefundInput;
    try {
      const result = await this.provider.refundPayment(
        payment.providerPaymentId,
        { amount: { amountMinor, currency: payment.currency } },
        {
          correlationId: context.correlationId,
          idempotencyKey: started.attempt.providerIdempotencyKey,
          actorId: user.id,
        },
      );
      resolution = {
        paymentId: payment.id,
        attemptId: started.attempt.id,
        attemptStatus: 'REFUNDED',
        providerReference: result.refund.reference,
      };
    } catch (error) {
      const code = this.errorCodeOf(error);
      resolution = {
        paymentId: payment.id,
        attemptId: started.attempt.id,
        attemptStatus: UNKNOWN_OUTCOME_CODES.includes(code)
          ? 'UNKNOWN'
          : 'REJECTED',
        errorCode: code,
      };
      this.logger.warn(
        `Reembolso del pago ${payment.id} no confirmado por la pasarela (${code}).`,
      );
    }

    const updated = await this.repository.resolveRefund(resolution);
    if (updated.status === 'REFUNDED') {
      await this.markOrderRefunded(updated, user, context);
    }
    return this.refundResult(updated);
  }

  private async refundResult(payment: PaymentRecord): Promise<PaymentDto> {
    const fresh = (await this.repository.findById(payment.id)) ?? payment;
    return toPaymentDto(fresh, await this.repository.listAttempts(fresh.id));
  }

  private async replay(
    existing: PaymentRecord,
    order: OrderDto,
    fingerprint: string,
    user: AuthUserContext,
    context: OperationContext,
  ): Promise<PaymentDto> {
    if (
      existing.orderId !== order.id ||
      existing.requestFingerprint !== fingerprint
    ) {
      throw new ConflictException(
        'La llave de idempotencia ya se usó con otra solicitud.',
      );
    }
    await this.convergeOrder(existing, order, user, context);
    return toPaymentDto(existing);
  }

  private async chargeWithProvider(
    payment: PaymentRecord,
    attempt: { id: string; providerIdempotencyKey: string },
    order: OrderDto,
    user: AuthUserContext,
    context: OperationContext,
  ): Promise<PaymentDto> {
    let resolution: ResolveChargeInput;
    try {
      const provider = await this.provider.createPayment(
        {
          orderId: order.id,
          amount: {
            amountMinor: payment.amountMinor,
            currency: payment.currency,
          },
          method: 'CARD',
          paymentToken: payment.paymentToken as string,
        },
        {
          correlationId: context.correlationId,
          idempotencyKey: attempt.providerIdempotencyKey,
          actorId: user.id,
        },
      );
      resolution = this.resolutionFromProvider(payment, attempt.id, provider);
    } catch (error) {
      const code = this.errorCodeOf(error);
      const unknownOutcome = UNKNOWN_OUTCOME_CODES.includes(code);
      resolution = {
        paymentId: payment.id,
        attemptId: attempt.id,
        paymentStatus: unknownOutcome ? 'UNKNOWN' : 'REJECTED',
        attemptStatus: unknownOutcome ? 'UNKNOWN' : 'REJECTED',
        failureCode: unknownOutcome ? null : code,
        errorCode: code,
      };
      this.logger.warn(
        `Cobro ${payment.id} sin resultado definitivo de la pasarela (${code}).`,
      );
    }

    const updated = await this.repository.resolveCharge(resolution);
    await this.convergeOrder(updated, order, user, context);
    return toPaymentDto(updated);
  }

  private resolutionFromProvider(
    payment: PaymentRecord,
    attemptId: string,
    provider: ProviderPayment,
  ): ResolveChargeInput {
    const consistent =
      provider.amount.amountMinor === payment.amountMinor &&
      provider.amount.currency === payment.currency;

    if (consistent && provider.status === 'APPROVED') {
      return {
        paymentId: payment.id,
        attemptId,
        paymentStatus: 'APPROVED',
        attemptStatus: 'APPROVED',
        providerPaymentId: provider.paymentId,
        providerReference: provider.reference,
        authorizationCode: provider.authorizationCode,
      };
    }
    if (consistent && provider.status === 'REJECTED') {
      return {
        paymentId: payment.id,
        attemptId,
        paymentStatus: 'REJECTED',
        attemptStatus: 'REJECTED',
        providerPaymentId: provider.paymentId,
        providerReference: provider.reference,
        failureCode: provider.failureCode ?? 'CARD_DECLINED',
      };
    }
    // Una respuesta incoherente no autoriza a dar el cobro por rechazado.
    return {
      paymentId: payment.id,
      attemptId,
      paymentStatus: 'UNKNOWN',
      attemptStatus: 'UNKNOWN',
      providerPaymentId: provider.paymentId,
      errorCode: 'PROVIDER_INVALID_RESPONSE',
    };
  }

  /** Si el pago está aprobado y la orden sigue pendiente, la marca como pagada (idempotente). */
  private async convergeOrder(
    payment: PaymentRecord,
    order: OrderDto,
    user: AuthUserContext,
    context: OperationContext,
  ): Promise<void> {
    if (payment.status !== 'APPROVED' || order.status !== 'PENDING_PAYMENT') {
      return;
    }
    try {
      await this.orders.transitionOrderStatus(
        payment.orderId,
        'PAID',
        { correlationId: context.correlationId, actorId: user.id },
        'Pago aprobado por la pasarela',
      );
    } catch (error) {
      this.logger.error(
        `No se pudo marcar como pagada la orden ${payment.orderId}: ${
          error instanceof Error ? error.message : 'error desconocido'
        }`,
      );
    }
  }

  private async markOrderRefunded(
    payment: PaymentRecord,
    user: AuthUserContext,
    context: OperationContext,
  ): Promise<void> {
    try {
      await this.orders.transitionOrderStatus(
        payment.orderId,
        'REFUNDED',
        { correlationId: context.correlationId, actorId: user.id },
        'Reembolso total del pago',
      );
    } catch (error) {
      // Una transición inválida (orden cancelada o ya reembolsada) no revierte el reembolso.
      this.logger.warn(
        `La orden ${payment.orderId} no pasó a REFUNDED: ${
          error instanceof Error ? error.message : 'error desconocido'
        }`,
      );
    }
  }

  private requireIdempotencyKey(context: OperationContext): string {
    const key = context.idempotencyKey?.trim();
    if (!key) {
      throw new BadRequestException(
        'La cabecera Idempotency-Key es obligatoria para esta operación.',
      );
    }
    return key;
  }

  private activePaymentConflict(status: PaymentStatus): ConflictException {
    return new ConflictException(
      ACTIVE_PAYMENT_MESSAGES[status] ?? ACTIVE_PAYMENT_MESSAGES.PENDING,
    );
  }

  private paymentNotFound(): NotFoundException {
    return new NotFoundException('El pago solicitado no existe.');
  }

  private errorCodeOf(error: unknown): string {
    return error instanceof PaymentProviderError
      ? error.code
      : 'UNEXPECTED_ERROR';
  }
}

function hasAnyRole(user: AuthUserContext, roles: readonly string[]): boolean {
  return user.roles.some((role) => roles.includes(role));
}
