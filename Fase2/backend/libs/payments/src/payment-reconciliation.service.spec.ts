import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import {
  PaymentProviderError,
  type PaymentProviderPort,
  type ProviderPayment,
} from '@sgo/contracts';
import {
  PaymentReconciliationService,
  ReconciliationPaymentNotFoundError,
} from './payment-reconciliation.service.js';
import type {
  ApplyResolutionInput,
  PaymentReconciliationStore,
  ReconcilablePayment,
} from './payment-reconciliation.store.js';

const PAYMENT_ID = '00000000-0000-4000-8000-000000000001';
const ORDER_ID = '00000000-0000-4000-8000-000000000002';

function payment(overrides: Partial<ReconcilablePayment> = {}) {
  return {
    id: PAYMENT_ID,
    orderId: ORDER_ID,
    status: 'UNKNOWN',
    amountMinor: 25_000,
    currency: 'GTQ',
    paymentToken: 'tok_demo_visa',
    createdAt: new Date(Date.now() - 600_000),
    updatedAt: new Date(Date.now() - 600_000),
    ...overrides,
  } as ReconcilablePayment;
}

function providerPayment(
  overrides: Partial<ProviderPayment> = {},
): ProviderPayment {
  return {
    paymentId: 'pay_provider_1',
    reference: 'PK-0001',
    authorizationCode: 'AUTH01',
    idempotencyKey: `payment:${PAYMENT_ID}`,
    orderId: ORDER_ID,
    amount: { amountMinor: 25_000, currency: 'GTQ' },
    status: 'APPROVED',
    failureCode: null,
    refundedAmountMinor: 0,
    refunds: [],
    createdAt: '2026-09-21T10:00:00.000Z',
    updatedAt: '2026-09-21T10:00:00.000Z',
    ...overrides,
  };
}

describe('PaymentReconciliationService', () => {
  let store: {
    findForReconciliation: ReturnType<typeof vi.fn>;
    applyResolution: ReturnType<typeof vi.fn>;
  };
  let provider: {
    findPaymentByIdempotencyKey: ReturnType<typeof vi.fn>;
    createPayment: ReturnType<typeof vi.fn>;
  };
  let service: PaymentReconciliationService;

  const reconcile = () =>
    service.reconcile(PAYMENT_ID, {
      trigger: 'WORKER',
      correlationId: 'corr-1',
    });
  const applied = (): ApplyResolutionInput =>
    store.applyResolution.mock.calls[0][0] as ApplyResolutionInput;

  beforeEach(() => {
    store = {
      findForReconciliation: vi.fn().mockResolvedValue(payment()),
      applyResolution: vi.fn().mockImplementation(
        async (input: ApplyResolutionInput) => ({
          status: input.resolution.paymentStatus,
          previousStatus: 'UNKNOWN',
        }),
      ),
    };
    provider = {
      findPaymentByIdempotencyKey: vi.fn().mockResolvedValue(providerPayment()),
      createPayment: vi.fn().mockResolvedValue(providerPayment()),
    };
    const config = { get: (_key: string, fallback: unknown) => fallback };
    service = new PaymentReconciliationService(
      store as unknown as PaymentReconciliationStore,
      provider as unknown as PaymentProviderPort,
      config as unknown as ConfigService,
    );
  });

  it('aprueba el cobro cuando PayKlik ya lo procesó, sin cobrar de nuevo', async () => {
    const result = await reconcile();

    expect(result).toEqual({
      outcome: 'APPROVED',
      status: 'APPROVED',
      errorCode: null,
    });
    expect(provider.findPaymentByIdempotencyKey).toHaveBeenCalledWith(
      `payment:${PAYMENT_ID}`,
      expect.objectContaining({ correlationId: 'corr-1' }),
    );
    expect(provider.createPayment).not.toHaveBeenCalled();
    expect(applied()).toMatchObject({
      paymentId: PAYMENT_ID,
      trigger: 'WORKER',
      resolution: {
        paymentStatus: 'APPROVED',
        providerPaymentId: 'pay_provider_1',
        providerReference: 'PK-0001',
        authorizationCode: 'AUTH01',
      },
    });
  });

  it('registra el rechazo del emisor como REJECTED', async () => {
    provider.findPaymentByIdempotencyKey.mockResolvedValue(
      providerPayment({ status: 'REJECTED', failureCode: 'CARD_DECLINED' }),
    );

    const result = await reconcile();

    expect(result.outcome).toBe('REJECTED');
    expect(applied().resolution).toMatchObject({
      paymentStatus: 'REJECTED',
      failureCode: 'CARD_DECLINED',
    });
  });

  it('si PayKlik nunca lo procesó, reintenta el cobro con la misma llave y alias', async () => {
    provider.findPaymentByIdempotencyKey.mockResolvedValue(null);

    const result = await reconcile();

    expect(result.outcome).toBe('APPROVED');
    expect(provider.createPayment).toHaveBeenCalledTimes(1);
    expect(provider.createPayment).toHaveBeenCalledWith(
      {
        orderId: ORDER_ID,
        amount: { amountMinor: 25_000, currency: 'GTQ' },
        method: 'CARD',
        paymentToken: 'tok_demo_visa',
      },
      expect.objectContaining({ idempotencyKey: `payment:${PAYMENT_ID}` }),
    );
  });

  it('sin alias de tarjeta no reintenta y pide revisión de Finanzas', async () => {
    store.findForReconciliation.mockResolvedValue(
      payment({ paymentToken: null }),
    );
    provider.findPaymentByIdempotencyKey.mockResolvedValue(null);

    const result = await reconcile();

    expect(result).toMatchObject({
      outcome: 'NEEDS_REVIEW',
      status: 'UNKNOWN',
      errorCode: 'PAYMENT_TOKEN_UNAVAILABLE',
    });
    expect(provider.createPayment).not.toHaveBeenCalled();
  });

  it.each(['PROVIDER_TIMEOUT', 'PROVIDER_UNAVAILABLE'] as const)(
    'con %s en la consulta el cobro sigue desconocido y no se reintenta a ciegas',
    async (code) => {
      provider.findPaymentByIdempotencyKey.mockRejectedValue(
        new PaymentProviderError(code),
      );

      const result = await reconcile();

      expect(result).toEqual({
        outcome: 'STILL_UNKNOWN',
        status: 'UNKNOWN',
        errorCode: code,
      });
      expect(provider.createPayment).not.toHaveBeenCalled();
    },
  );

  it('con timeout al reintentar el cobro sigue desconocido, nunca rechazado', async () => {
    provider.findPaymentByIdempotencyKey.mockResolvedValue(null);
    provider.createPayment.mockRejectedValue(
      new PaymentProviderError('PROVIDER_TIMEOUT'),
    );

    const result = await reconcile();

    expect(result.outcome).toBe('STILL_UNKNOWN');
    expect(applied().resolution.paymentStatus).toBe('UNKNOWN');
  });

  it('un fallo no transitorio del proveedor pasa a revisión en lugar de rechazar el cobro', async () => {
    provider.findPaymentByIdempotencyKey.mockRejectedValue(
      new PaymentProviderError('PROVIDER_IDEMPOTENCY_CONFLICT'),
    );

    const result = await reconcile();

    expect(result).toMatchObject({
      outcome: 'NEEDS_REVIEW',
      errorCode: 'PROVIDER_IDEMPOTENCY_CONFLICT',
    });
    expect(applied().resolution.paymentStatus).toBe('UNKNOWN');
  });

  it.each([
    ['monto distinto', { amount: { amountMinor: 1, currency: 'GTQ' } }],
    ['moneda distinta', { amount: { amountMinor: 25_000, currency: 'USD' } }],
    ['otra orden', { orderId: '00000000-0000-4000-8000-000000000099' }],
    ['estado REFUNDED', { status: 'REFUNDED' as const }],
  ])('una respuesta incoherente (%s) exige revisión', async (_name, patch) => {
    provider.findPaymentByIdempotencyKey.mockResolvedValue(
      providerPayment(patch),
    );

    const result = await reconcile();

    expect(result).toMatchObject({
      outcome: 'NEEDS_REVIEW',
      status: 'UNKNOWN',
      errorCode: 'PROVIDER_INVALID_RESPONSE',
    });
  });

  it('un cobro ya resuelto no consulta a la pasarela ni cambia nada', async () => {
    store.findForReconciliation.mockResolvedValue(
      payment({ status: 'APPROVED' }),
    );

    const result = await reconcile();

    expect(result).toEqual({
      outcome: 'ALREADY_RESOLVED',
      status: 'APPROVED',
      errorCode: null,
    });
    expect(provider.findPaymentByIdempotencyKey).not.toHaveBeenCalled();
    expect(store.applyResolution).not.toHaveBeenCalled();
  });

  it('un cobro PENDING reciente lo sigue procesando la API', async () => {
    store.findForReconciliation.mockResolvedValue(
      payment({ status: 'PENDING', updatedAt: new Date() }),
    );

    const result = await reconcile();

    expect(result.outcome).toBe('IN_PROGRESS');
    expect(provider.findPaymentByIdempotencyKey).not.toHaveBeenCalled();
  });

  it('un cobro PENDING huérfano se concilia como uno desconocido', async () => {
    store.findForReconciliation.mockResolvedValue(
      payment({ status: 'PENDING' }),
    );

    const result = await reconcile();

    expect(result.outcome).toBe('APPROVED');
  });

  it('si otro proceso lo resolvió durante la consulta, termina sin cambios', async () => {
    store.applyResolution.mockResolvedValue(null);

    const result = await reconcile();

    expect(result.outcome).toBe('ALREADY_RESOLVED');
  });

  it('falla si el pago no existe', async () => {
    store.findForReconciliation.mockResolvedValue(null);

    await expect(reconcile()).rejects.toBeInstanceOf(
      ReconciliationPaymentNotFoundError,
    );
  });

  it('respeta la cancelación del worker en lugar de registrar un resultado', async () => {
    const controller = new AbortController();
    controller.abort();
    provider.findPaymentByIdempotencyKey.mockRejectedValue(
      new PaymentProviderError('PROVIDER_TIMEOUT'),
    );

    await expect(
      service.reconcile(PAYMENT_ID, {
        trigger: 'WORKER',
        correlationId: 'corr-1',
        signal: controller.signal,
      }),
    ).rejects.toBeInstanceOf(PaymentProviderError);
    expect(store.applyResolution).not.toHaveBeenCalled();
  });
});
