import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PaymentProviderError,
  type AuthUserContext,
  type CreatePaymentRequestDto,
  type OperationContext,
  type OrderDto,
  type OrderStatus,
  type PaymentProviderPort,
  type ProviderPayment,
} from '@sgo/contracts';
import type { OrderUseCases } from '../../orders/application/ports/order-use-cases.port.js';
import type { PaymentAttemptRecord, PaymentRecord } from '../domain/payment.js';
import {
  ActivePaymentExistsError,
  PaymentIdempotencyConflictError,
  PaymentStateConflictError,
  type NewPaymentInput,
  type PaymentsRepositoryPort,
  type ResolveChargeInput,
  type ResolveRefundInput,
  type StartRefundInput,
} from './ports/payments-repository.port.js';
import { PaymentsService } from './payments.service.js';

/** Repositorio en memoria que respeta las mismas reglas de unicidad y estado que PostgreSQL. */
class InMemoryPaymentsRepository implements PaymentsRepositoryPort {
  readonly payments = new Map<string, PaymentRecord>();
  readonly attempts: PaymentAttemptRecord[] = [];

  async findById(id: string) {
    return this.copy(this.payments.get(id));
  }

  async findByIdempotencyKey(key: string) {
    return this.copy(
      [...this.payments.values()].find((p) => p.idempotencyKey === key),
    );
  }

  async findActiveByOrderId(orderId: string) {
    return this.copy(
      [...this.payments.values()].find(
        (p) =>
          p.orderId === orderId &&
          ['PENDING', 'UNKNOWN', 'APPROVED', 'REFUND_PENDING'].includes(
            p.status,
          ),
      ),
    );
  }

  async listByOrderId(orderId: string) {
    return [...this.payments.values()]
      .filter((p) => p.orderId === orderId)
      .map((p) => ({ ...p }))
      .reverse();
  }

  async listAttempts(paymentId: string) {
    return this.attempts
      .filter((a) => a.paymentId === paymentId)
      .map((a) => ({ ...a }));
  }

  async createPaymentWithAttempt(input: NewPaymentInput) {
    // Verificación e inserción sin esperas intermedias: equivalen a los índices únicos de PostgreSQL.
    const payments = [...this.payments.values()];
    if (payments.some((p) => p.idempotencyKey === input.idempotencyKey)) {
      throw new PaymentIdempotencyConflictError();
    }
    if (
      payments.some(
        (p) =>
          p.orderId === input.orderId &&
          ['PENDING', 'UNKNOWN', 'APPROVED', 'REFUND_PENDING'].includes(
            p.status,
          ),
      )
    ) {
      throw new ActivePaymentExistsError();
    }
    const now = new Date();
    const payment: PaymentRecord = {
      id: input.paymentId,
      orderId: input.orderId,
      customerId: input.customerId,
      channel: input.channel,
      method: input.method,
      amountMinor: input.amountMinor,
      currency: input.currency,
      status: 'PENDING',
      idempotencyKey: input.idempotencyKey,
      requestFingerprint: input.requestFingerprint,
      paymentToken: input.paymentToken,
      providerPaymentId: null,
      providerReference: null,
      authorizationCode: null,
      failureCode: null,
      refundedAmountMinor: 0,
      createdAt: now,
      updatedAt: now,
    };
    this.payments.set(payment.id, payment);
    const attempt = this.newAttempt({
      id: input.attemptId,
      paymentId: payment.id,
      kind: 'CHARGE',
      number: 1,
      operationKey: input.idempotencyKey,
      providerKey: input.providerIdempotencyKey,
      amountMinor: input.amountMinor,
      currency: input.currency,
      actorId: input.actorId,
      channel: input.channel,
      correlationId: input.correlationId,
    });
    return { payment: { ...payment }, attempt: { ...attempt } };
  }

  async resolveCharge(input: ResolveChargeInput) {
    const attempt = this.attempts.find((a) => a.id === input.attemptId);
    if (attempt && ['PENDING', 'UNKNOWN'].includes(attempt.status)) {
      attempt.status = input.attemptStatus;
      attempt.errorCode = input.errorCode ?? null;
      attempt.finishedAt = new Date();
    }
    const payment = this.payments.get(input.paymentId)!;
    if (['PENDING', 'UNKNOWN'].includes(payment.status)) {
      payment.status = input.paymentStatus;
      payment.providerPaymentId =
        input.providerPaymentId ?? payment.providerPaymentId;
      payment.providerReference =
        input.providerReference ?? payment.providerReference;
      payment.authorizationCode =
        input.authorizationCode ?? payment.authorizationCode;
      payment.failureCode = input.failureCode ?? null;
    }
    return { ...payment };
  }

  async findLatestRefundAttempt(paymentId: string, operationKey: string) {
    const found = this.attempts
      .filter(
        (a) =>
          a.paymentId === paymentId &&
          a.kind === 'REFUND' &&
          a.operationKey === operationKey,
      )
      .sort((a, b) => b.attemptNumber - a.attemptNumber)[0];
    return found ? { ...found } : null;
  }

  async startRefund(input: StartRefundInput) {
    const payment = this.payments.get(input.paymentId);
    if (!payment) throw new PaymentStateConflictError();
    const latest = await this.findLatestRefundAttempt(
      input.paymentId,
      input.operationKey,
    );
    const retry =
      payment.status === 'REFUND_PENDING' && latest?.status === 'UNKNOWN';
    if (payment.status !== 'APPROVED' && !retry) {
      throw new PaymentStateConflictError();
    }
    const previous = this.attempts.filter(
      (a) => a.paymentId === input.paymentId && a.kind === 'REFUND',
    );
    const attempt = this.newAttempt({
      id: input.attemptId,
      paymentId: input.paymentId,
      kind: 'REFUND',
      number: previous.length + 1,
      operationKey: input.operationKey,
      providerKey: input.providerIdempotencyKey,
      amountMinor: input.amountMinor,
      currency: input.currency,
      actorId: input.actorId,
      channel: input.channel,
      correlationId: input.correlationId,
    });
    payment.status = 'REFUND_PENDING';
    return { payment: { ...payment }, attempt: { ...attempt } };
  }

  async resolveRefund(input: ResolveRefundInput) {
    const payment = this.payments.get(input.paymentId)!;
    const attempt = this.attempts.find((a) => a.id === input.attemptId);
    if (attempt && ['PENDING', 'UNKNOWN'].includes(attempt.status)) {
      attempt.status = input.attemptStatus;
      attempt.errorCode = input.errorCode ?? null;
      attempt.providerReference = input.providerReference ?? null;
      attempt.finishedAt = new Date();
      if (input.attemptStatus === 'REFUNDED') {
        payment.refundedAmountMinor += attempt.amountMinor;
        payment.status =
          payment.refundedAmountMinor >= payment.amountMinor
            ? 'REFUNDED'
            : 'APPROVED';
      } else if (input.attemptStatus === 'REJECTED') {
        payment.status = 'APPROVED';
      }
    }
    return { ...payment };
  }

  private newAttempt(input: {
    id: string;
    paymentId: string;
    kind: 'CHARGE' | 'REFUND';
    number: number;
    operationKey: string;
    providerKey: string;
    amountMinor: number;
    currency: string;
    actorId: string | null;
    channel: PaymentAttemptRecord['channel'];
    correlationId: string;
  }): PaymentAttemptRecord {
    const attempt: PaymentAttemptRecord = {
      id: input.id,
      paymentId: input.paymentId,
      kind: input.kind,
      attemptNumber: input.number,
      operationKey: input.operationKey,
      providerIdempotencyKey: input.providerKey,
      amountMinor: input.amountMinor,
      currency: input.currency,
      status: 'PENDING',
      providerReference: null,
      errorCode: null,
      actorId: input.actorId,
      channel: input.channel,
      correlationId: input.correlationId,
      startedAt: new Date(),
      finishedAt: null,
    };
    this.attempts.push(attempt);
    return attempt;
  }

  private copy(payment: PaymentRecord | undefined) {
    return payment ? { ...payment } : null;
  }
}

const customer: AuthUserContext = {
  id: 'customer-1',
  email: 'cliente@megastore.com',
  fullName: 'Cliente Demo',
  roles: ['CLIENT'],
  channel: 'WEB',
};
const otherCustomer: AuthUserContext = { ...customer, id: 'customer-2' };
const finance: AuthUserContext = {
  ...customer,
  id: 'finance-1',
  roles: ['FINANCE'],
};

const ORDER_ID = 'a0000000-0000-4000-8000-000000000001';

function makeOrder(status: OrderStatus = 'PENDING_PAYMENT'): OrderDto {
  return {
    id: ORDER_ID,
    orderNumber: 'ORD-20260921-ABC123',
    customerId: customer.id,
    channel: 'WEB',
    total: { amountMinor: 25000, currency: 'GTQ' },
    status,
    items: [],
    history: [],
    createdAt: '2026-09-21T00:00:00.000Z',
    updatedAt: '2026-09-21T00:00:00.000Z',
  };
}

function makeProviderPayment(
  overrides: Partial<ProviderPayment> = {},
): ProviderPayment {
  return {
    paymentId: 'provider-payment-1',
    reference: 'PK-ABC123',
    authorizationCode: 'A1B2C3',
    idempotencyKey: 'ignored',
    orderId: ORDER_ID,
    amount: { amountMinor: 25000, currency: 'GTQ' },
    status: 'APPROVED',
    failureCode: null,
    refundedAmountMinor: 0,
    refunds: [],
    createdAt: '2026-09-21T00:00:00.000Z',
    updatedAt: '2026-09-21T00:00:00.000Z',
    ...overrides,
  };
}

describe('PaymentsService', () => {
  let repository: InMemoryPaymentsRepository;
  let order: OrderDto;
  let provider: {
    createPayment: ReturnType<typeof vi.fn>;
    getPayment: ReturnType<typeof vi.fn>;
    findPaymentByIdempotencyKey: ReturnType<typeof vi.fn>;
    refundPayment: ReturnType<typeof vi.fn>;
  };
  let orders: {
    getOrderById: ReturnType<typeof vi.fn>;
    transitionOrderStatus: ReturnType<typeof vi.fn>;
  };
  let service: PaymentsService;

  const card: CreatePaymentRequestDto = {
    method: 'CARD',
    paymentToken: 'tok_demo_visa',
  };

  const ctx = (key?: string): OperationContext => ({
    correlationId: 'correlation-1',
    actorId: customer.id,
    idempotencyKey: key,
  });

  beforeEach(() => {
    repository = new InMemoryPaymentsRepository();
    order = makeOrder();
    provider = {
      createPayment: vi
        .fn()
        .mockImplementation(async () => makeProviderPayment()),
      getPayment: vi.fn(),
      findPaymentByIdempotencyKey: vi.fn(),
      refundPayment: vi.fn().mockImplementation(async (_id, request) => ({
        refund: {
          refundId: 'refund-1',
          reference: 'PKR-1',
          amount: request.amount,
          createdAt: '2026-09-21T00:00:00.000Z',
        },
        paymentId: 'provider-payment-1',
        paymentStatus: 'APPROVED',
        refundedAmountMinor: request.amount.amountMinor,
        remainingAmountMinor: 0,
      })),
    };
    orders = {
      getOrderById: vi
        .fn()
        .mockImplementation(async (_id, user: AuthUserContext) => {
          const staff = user.roles.some((r) =>
            ['CALL_CENTER', 'ADMIN'].includes(r),
          );
          if (!staff && order.customerId !== user.id) {
            throw new ForbiddenException(
              'No tiene permisos para consultar esta orden.',
            );
          }
          return { ...order };
        }),
      transitionOrderStatus: vi.fn().mockImplementation(async (_id, status) => {
        order = { ...order, status };
        return order;
      }),
    };
    service = new PaymentsService(
      repository,
      provider as unknown as PaymentProviderPort,
      orders as unknown as OrderUseCases,
    );
  });

  describe('cobro con tarjeta', () => {
    it('aprueba el cobro con el monto de la orden y la marca como pagada', async () => {
      const payment = await service.createPayment(
        ORDER_ID,
        card,
        customer,
        ctx('key-0001'),
      );

      expect(payment).toMatchObject({
        orderId: ORDER_ID,
        status: 'APPROVED',
        amount: { amountMinor: 25000, currency: 'GTQ' },
        reference: 'PK-ABC123',
        failureMessage: null,
      });
      expect(provider.createPayment).toHaveBeenCalledTimes(1);
      const [request, providerContext] = provider.createPayment.mock.calls[0];
      expect(request).toEqual({
        orderId: ORDER_ID,
        amount: { amountMinor: 25000, currency: 'GTQ' },
        method: 'CARD',
        paymentToken: 'tok_demo_visa',
      });
      expect(providerContext.idempotencyKey).toBe(`payment:${payment.id}`);
      expect(orders.transitionOrderStatus).toHaveBeenCalledWith(
        ORDER_ID,
        'PAID',
        expect.objectContaining({ actorId: customer.id }),
        expect.any(String),
      );
    });

    it('ignora un monto adulterado y no expone alias, llaves ni ids del proveedor', async () => {
      const forged = { ...card, amount: { amountMinor: 1, currency: 'GTQ' } };

      const payment = await service.createPayment(
        ORDER_ID,
        forged as CreatePaymentRequestDto,
        customer,
        ctx('key-0001'),
      );

      expect(provider.createPayment.mock.calls[0][0].amount.amountMinor).toBe(
        25000,
      );
      const serialized = JSON.stringify(payment);
      for (const secret of [
        'tok_demo_visa',
        'key-0001',
        'provider-payment-1',
        'payment:',
      ]) {
        expect(serialized).not.toContain(secret);
      }
    });

    it('rechazo del emisor: no cambia la orden y permite un nuevo intento con otra llave', async () => {
      provider.createPayment.mockResolvedValueOnce(
        makeProviderPayment({
          status: 'REJECTED',
          authorizationCode: null,
          failureCode: 'CARD_DECLINED',
        }),
      );

      const rejected = await service.createPayment(
        ORDER_ID,
        card,
        customer,
        ctx('key-0001'),
      );

      expect(rejected).toMatchObject({
        status: 'REJECTED',
        failureCode: 'CARD_DECLINED',
      });
      expect(rejected.failureMessage).toContain('rechazada');
      expect(orders.transitionOrderStatus).not.toHaveBeenCalled();

      const retry = await service.createPayment(
        ORDER_ID,
        card,
        customer,
        ctx('key-0002'),
      );
      expect(retry.status).toBe('APPROVED');
      expect(retry.id).not.toBe(rejected.id);
    });

    it.each([
      'PROVIDER_TIMEOUT',
      'PROVIDER_UNAVAILABLE',
      'PROVIDER_INVALID_RESPONSE',
    ] as const)(
      '%s deja el cobro en verificación y bloquea nuevos intentos',
      async (code) => {
        provider.createPayment.mockRejectedValueOnce(
          new PaymentProviderError(code),
        );

        const unknown = await service.createPayment(
          ORDER_ID,
          card,
          customer,
          ctx('key-0001'),
        );

        expect(unknown.status).toBe('UNKNOWN');
        expect(unknown.failureMessage).toBeNull();
        expect(orders.transitionOrderStatus).not.toHaveBeenCalled();
        await expect(
          service.createPayment(ORDER_ID, card, customer, ctx('key-0002')),
        ).rejects.toThrow(/verificación/);
        expect(provider.createPayment).toHaveBeenCalledTimes(1);
        const attempts = await repository.listAttempts(unknown.id);
        expect(attempts[0]).toMatchObject({
          status: 'UNKNOWN',
          errorCode: code,
        });
      },
    );

    it('un error técnico de credenciales se rechaza sin dejar el cobro en verificación', async () => {
      provider.createPayment.mockRejectedValueOnce(
        new PaymentProviderError('PROVIDER_UNAUTHORIZED'),
      );

      const payment = await service.createPayment(
        ORDER_ID,
        card,
        customer,
        ctx('key-0001'),
      );

      expect(payment.status).toBe('REJECTED');
      expect(payment.failureMessage).toContain('No fue posible procesar');
    });

    it('una respuesta con otro monto no da el cobro por aprobado ni por rechazado', async () => {
      provider.createPayment.mockResolvedValueOnce(
        makeProviderPayment({ amount: { amountMinor: 100, currency: 'GTQ' } }),
      );

      const payment = await service.createPayment(
        ORDER_ID,
        card,
        customer,
        ctx('key-0001'),
      );

      expect(payment.status).toBe('UNKNOWN');
      expect(orders.transitionOrderStatus).not.toHaveBeenCalled();
    });
  });

  describe('idempotencia y doble envío', () => {
    it('repetir la llave devuelve el mismo pago sin volver a cobrar', async () => {
      const first = await service.createPayment(
        ORDER_ID,
        card,
        customer,
        ctx('key-0001'),
      );
      const replay = await service.createPayment(
        ORDER_ID,
        card,
        customer,
        ctx('key-0001'),
      );

      expect(replay).toEqual(first);
      expect(provider.createPayment).toHaveBeenCalledTimes(1);
    });

    it('rechaza reutilizar la llave con otra solicitud', async () => {
      await service.createPayment(ORDER_ID, card, customer, ctx('key-0001'));

      await expect(
        service.createPayment(
          ORDER_ID,
          { method: 'CARD', paymentToken: 'tok_demo_other' },
          customer,
          ctx('key-0001'),
        ),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('dos envíos simultáneos con la misma llave cobran una sola vez', async () => {
      const [first, second] = await Promise.all([
        service.createPayment(ORDER_ID, card, customer, ctx('key-0001')),
        service.createPayment(ORDER_ID, card, customer, ctx('key-0001')),
      ]);

      expect(first.id).toBe(second.id);
      expect(provider.createPayment).toHaveBeenCalledTimes(1);
      expect(repository.payments.size).toBe(1);
    });

    describe('carrera: la búsqueda por llave lee antes de que el primero confirme', () => {
      // El primer envío queda con su pago PENDING mientras PayKlik responde.
      let release: () => void;
      let first: Promise<Awaited<ReturnType<PaymentsService['createPayment']>>>;

      beforeEach(async () => {
        provider.createPayment.mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              release = () => resolve(makeProviderPayment());
            }),
        );
        first = service.createPayment(ORDER_ID, card, customer, ctx('key-0001'));
        await vi.waitFor(() => expect(repository.payments.size).toBe(1));
        // En PostgreSQL (READ COMMITTED) el segundo puede no ver aún el pago por llave.
        vi.spyOn(repository, 'findByIdempotencyKey').mockResolvedValueOnce(null);
      });

      it('el pago activo con la misma llave se devuelve como replay, sin 409', async () => {
        const second = await service.createPayment(
          ORDER_ID,
          card,
          customer,
          ctx('key-0001'),
        );
        release();

        expect(second.id).toBe((await first).id);
        expect(provider.createPayment).toHaveBeenCalledTimes(1);
        expect(repository.payments.size).toBe(1);
      });

      it('si la inserción choca con el pago activo, busca otra vez por llave y devuelve el del ganador', async () => {
        vi.spyOn(repository, 'findActiveByOrderId').mockResolvedValueOnce(null);
        vi.spyOn(repository, 'createPaymentWithAttempt').mockRejectedValueOnce(
          new ActivePaymentExistsError(),
        );

        const second = await service.createPayment(
          ORDER_ID,
          card,
          customer,
          ctx('key-0001'),
        );
        release();

        expect(second.id).toBe((await first).id);
        expect(provider.createPayment).toHaveBeenCalledTimes(1);
      });

      it('la misma llave con otro payload sigue respondiendo 409', async () => {
        await expect(
          service.createPayment(
            ORDER_ID,
            { method: 'CARD', paymentToken: 'tok_demo_other' },
            customer,
            ctx('key-0001'),
          ),
        ).rejects.toBeInstanceOf(ConflictException);
        release();
        await first;
        expect(provider.createPayment).toHaveBeenCalledTimes(1);
      });

      it('otra llave sobre la orden con un pago activo sigue respondiendo 409', async () => {
        await expect(
          service.createPayment(ORDER_ID, card, customer, ctx('key-0002')),
        ).rejects.toBeInstanceOf(ConflictException);
        release();
        await first;
      });
    });

    it('dos envíos simultáneos con llaves distintas cobran una sola vez', async () => {
      const results = await Promise.allSettled([
        service.createPayment(ORDER_ID, card, customer, ctx('key-0001')),
        service.createPayment(ORDER_ID, card, customer, ctx('key-0002')),
      ]);

      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(provider.createPayment).toHaveBeenCalledTimes(1);
    });

    it('una orden con pago aprobado no admite otro cobro', async () => {
      await service.createPayment(ORDER_ID, card, customer, ctx('key-0001'));

      await expect(
        service.createPayment(ORDER_ID, card, customer, ctx('key-0002')),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('validaciones y permisos', () => {
    it('exige la Idempotency-Key', async () => {
      await expect(
        service.createPayment(ORDER_ID, card, customer, ctx(undefined)),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('no permite pagar la orden de otro cliente', async () => {
      await expect(
        service.createPayment(ORDER_ID, card, otherCustomer, ctx('key-0001')),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(provider.createPayment).not.toHaveBeenCalled();
    });

    it('solo admite pagar órdenes pendientes de pago', async () => {
      order = makeOrder('PAID');

      await expect(
        service.createPayment(ORDER_ID, card, customer, ctx('key-0001')),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('solo admite tarjeta: transferencia y billetera se rechazan sin llamar a PayKlik', async () => {
      for (const method of ['BANK_TRANSFER', 'DIGITAL_WALLET'] as const) {
        await expect(
          service.createPayment(
            ORDER_ID,
            { method },
            customer,
            ctx('key-0001'),
          ),
        ).rejects.toThrow(/no está disponible/);
      }

      expect(provider.createPayment).not.toHaveBeenCalled();
      expect(repository.payments.size).toBe(0);
    });
  });

  describe('consistencia con la orden', () => {
    it('si la orden no pudo marcarse como pagada, la consulta posterior lo corrige', async () => {
      orders.transitionOrderStatus.mockRejectedValueOnce(
        new Error('base de datos ocupada'),
      );

      const payment = await service.createPayment(
        ORDER_ID,
        card,
        customer,
        ctx('key-0001'),
      );
      expect(payment.status).toBe('APPROVED');
      expect(order.status).toBe('PENDING_PAYMENT');

      const listed = await service.listOrderPayments(ORDER_ID, customer, ctx());
      expect(listed[0].status).toBe('APPROVED');
      expect(order.status).toBe('PAID');
    });
  });

  describe('consulta', () => {
    it('el dueño consulta su pago sin intentos técnicos y Finanzas sí los ve', async () => {
      const payment = await service.createPayment(
        ORDER_ID,
        card,
        customer,
        ctx('key-0001'),
      );

      const owner = await service.getPayment(payment.id, customer);
      const financeView = await service.getPayment(payment.id, finance);

      expect(owner.attempts).toBeUndefined();
      expect(financeView.attempts).toHaveLength(1);
      await expect(
        service.getPayment(payment.id, otherCustomer),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        service.getPayment('missing', finance),
      ).rejects.toMatchObject({ status: 404 });
    });

    it('lista los pagos de la orden del más reciente al más antiguo', async () => {
      provider.createPayment.mockResolvedValueOnce(
        makeProviderPayment({
          status: 'REJECTED',
          failureCode: 'CARD_DECLINED',
        }),
      );
      await service.createPayment(ORDER_ID, card, customer, ctx('key-0001'));
      await service.createPayment(ORDER_ID, card, customer, ctx('key-0002'));

      const listed = await service.listOrderPayments(ORDER_ID, customer, ctx());

      expect(listed.map((p) => p.status)).toEqual(['APPROVED', 'REJECTED']);
    });
  });

  describe('reembolsos', () => {
    const refundKey = ctx('refund-0001');
    let paymentId: string;

    beforeEach(async () => {
      const payment = await service.createPayment(
        ORDER_ID,
        card,
        customer,
        ctx('key-0001'),
      );
      paymentId = payment.id;
    });

    it('reembolsa por completo, envía la llave estable y marca la orden como reembolsada', async () => {
      const refunded = await service.refundPayment(
        paymentId,
        {},
        finance,
        refundKey,
      );

      expect(refunded).toMatchObject({
        status: 'REFUNDED',
        refundedAmount: { amountMinor: 25000, currency: 'GTQ' },
      });
      const [providerPaymentId, request, providerContext] =
        provider.refundPayment.mock.calls[0];
      expect(providerPaymentId).toBe('provider-payment-1');
      expect(request.amount).toEqual({ amountMinor: 25000, currency: 'GTQ' });
      expect(providerContext.idempotencyKey).toBe(
        `refund:${paymentId}:refund-0001`,
      );
      expect(orders.transitionOrderStatus).toHaveBeenCalledWith(
        ORDER_ID,
        'REFUNDED',
        expect.anything(),
        expect.any(String),
      );
    });

    it('un reembolso parcial deja el pago aprobado con saldo pendiente', async () => {
      const partial = await service.refundPayment(
        paymentId,
        { amountMinor: 5000 },
        finance,
        refundKey,
      );

      expect(partial.status).toBe('APPROVED');
      expect(partial.refundedAmount.amountMinor).toBe(5000);
      expect(orders.transitionOrderStatus).toHaveBeenCalledTimes(1); // solo el PAID inicial
    });

    it('repetir la llave no reembolsa dos veces', async () => {
      await service.refundPayment(
        paymentId,
        { amountMinor: 5000 },
        finance,
        refundKey,
      );
      const replay = await service.refundPayment(
        paymentId,
        { amountMinor: 5000 },
        finance,
        refundKey,
      );

      expect(provider.refundPayment).toHaveBeenCalledTimes(1);
      expect(replay.refundedAmount.amountMinor).toBe(5000);
      await expect(
        service.refundPayment(
          paymentId,
          { amountMinor: 6000 },
          finance,
          refundKey,
        ),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('rechaza excesos y reembolsos de pagos ya reembolsados', async () => {
      await expect(
        service.refundPayment(
          paymentId,
          { amountMinor: 25001 },
          finance,
          refundKey,
        ),
      ).rejects.toMatchObject({ status: 422 });

      await service.refundPayment(paymentId, {}, finance, refundKey);
      await expect(
        service.refundPayment(paymentId, {}, finance, ctx('refund-0002')),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('un timeout deja el reembolso pendiente y el reintento con la misma llave lo completa', async () => {
      provider.refundPayment.mockRejectedValueOnce(
        new PaymentProviderError('PROVIDER_TIMEOUT'),
      );

      const pending = await service.refundPayment(
        paymentId,
        {},
        finance,
        refundKey,
      );
      expect(pending.status).toBe('REFUND_PENDING');
      expect(orders.transitionOrderStatus).toHaveBeenCalledTimes(1);

      const done = await service.refundPayment(
        paymentId,
        {},
        finance,
        refundKey,
      );
      expect(done.status).toBe('REFUNDED');
      expect(provider.refundPayment).toHaveBeenCalledTimes(2);
      expect(provider.refundPayment.mock.calls[1][2].idempotencyKey).toBe(
        provider.refundPayment.mock.calls[0][2].idempotencyKey,
      );
      expect(
        done.attempts?.filter((a) => a.kind === 'REFUND').map((a) => a.status),
      ).toEqual(['UNKNOWN', 'REFUNDED']);
    });

    it('un rechazo definitivo devuelve el pago a aprobado', async () => {
      provider.refundPayment.mockRejectedValueOnce(
        new PaymentProviderError('PROVIDER_REJECTED_REQUEST'),
      );

      const result = await service.refundPayment(
        paymentId,
        {},
        finance,
        refundKey,
      );

      expect(result.status).toBe('APPROVED');
      expect(result.refundedAmount.amountMinor).toBe(0);
    });
  });

  describe('reembolsos no permitidos', () => {
    it('un pago rechazado no se reembolsa', async () => {
      provider.createPayment.mockResolvedValueOnce(
        makeProviderPayment({
          status: 'REJECTED',
          failureCode: 'CARD_DECLINED',
        }),
      );
      const rejected = await service.createPayment(
        ORDER_ID,
        card,
        customer,
        ctx('key-0001'),
      );

      await expect(
        service.refundPayment(rejected.id, {}, finance, ctx('refund-0001')),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(provider.refundPayment).not.toHaveBeenCalled();
    });

    it('un pago en verificación aún no tiene identificador en la pasarela y no se reembolsa', async () => {
      provider.createPayment.mockRejectedValueOnce(
        new PaymentProviderError('PROVIDER_TIMEOUT'),
      );
      const unknown = await service.createPayment(
        ORDER_ID,
        card,
        customer,
        ctx('key-0001'),
      );

      await expect(
        service.refundPayment(unknown.id, {}, finance, ctx('refund-0001')),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(provider.refundPayment).not.toHaveBeenCalled();
    });
  });
});
