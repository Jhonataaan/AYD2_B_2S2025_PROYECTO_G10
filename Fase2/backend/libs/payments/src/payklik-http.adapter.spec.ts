import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import {
  PaymentProviderError,
  type CreateProviderPaymentRequest,
  type PaymentProviderContext,
} from '@sgo/contracts';
import { PayklikHttpAdapter } from './payklik-http.adapter.js';

const request: CreateProviderPaymentRequest = {
  orderId: 'order-1',
  amount: { amountMinor: 15000, currency: 'GTQ' },
  method: 'CARD',
  paymentToken: 'tok_demo_visa',
};

const context: PaymentProviderContext = {
  correlationId: 'correlation-1',
  idempotencyKey: 'payment:order-1:op-1',
};

const providerPayment = {
  paymentId: 'payment-1',
  reference: 'PK-ABC123',
  authorizationCode: 'A1B2C3',
  idempotencyKey: context.idempotencyKey,
  orderId: 'order-1',
  amountMinor: 15000,
  currency: 'GTQ',
  method: 'CARD',
  status: 'APPROVED',
  failureCode: null,
  refundedAmountMinor: 0,
  refunds: [],
  createdAt: '2026-09-21T00:00:00.000Z',
  updatedAt: '2026-09-21T00:00:00.000Z',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function makeAdapter(timeoutMs = 100) {
  const config = {
    get: vi.fn((key: string, fallback: unknown) => {
      if (key === 'PAYKLIK_BASE_URL') return 'http://payklik:3000/';
      if (key === 'PAYKLIK_API_KEY') return 'demo-key-1234';
      if (key === 'PAYKLIK_REQUEST_TIMEOUT_MS') return timeoutMs;
      return fallback;
    }),
  };
  return new PayklikHttpAdapter(config as unknown as ConfigService);
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('PayklikHttpAdapter', () => {
  describe('createPayment', () => {
    it('envía la credencial, la llave estable y la correlación, y mapea el pago', async () => {
      const fetchMock = vi.fn().mockResolvedValue(json(providerPayment, 201));
      vi.stubGlobal('fetch', fetchMock);

      const payment = await makeAdapter().createPayment(request, context);

      expect(fetchMock).toHaveBeenCalledWith(
        'http://payklik:3000/payments',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            authorization: 'Bearer demo-key-1234',
            'idempotency-key': context.idempotencyKey,
            'x-correlation-id': context.correlationId,
            'content-type': 'application/json',
          }),
          body: JSON.stringify({
            orderId: 'order-1',
            amount: { amountMinor: 15000, currency: 'GTQ' },
            method: 'CARD',
            paymentToken: 'tok_demo_visa',
          }),
        }),
      );
      expect(payment).toMatchObject({
        paymentId: 'payment-1',
        status: 'APPROVED',
        amount: { amountMinor: 15000, currency: 'GTQ' },
        authorizationCode: 'A1B2C3',
      });
    });

    it('rechaza una respuesta con otra llave de idempotencia', async () => {
      vi.stubGlobal(
        'fetch',
        vi
          .fn()
          .mockResolvedValue(
            json({ ...providerPayment, idempotencyKey: 'otra-llave' }, 201),
          ),
      );

      await expect(
        makeAdapter().createPayment(request, context),
      ).rejects.toMatchObject({ code: 'PROVIDER_INVALID_RESPONSE' });
    });

    it.each([
      [504, 'PROVIDER_TIMEOUT', true],
      [408, 'PROVIDER_TIMEOUT', true],
      [503, 'PROVIDER_UNAVAILABLE', true],
      [500, 'PROVIDER_UNAVAILABLE', true],
      [429, 'PROVIDER_UNAVAILABLE', true],
      [401, 'PROVIDER_UNAUTHORIZED', false],
      [400, 'PROVIDER_REJECTED_REQUEST', false],
    ])(
      'traduce HTTP %i en %s (reintentable: %s)',
      async (status, code, retryable) => {
        vi.stubGlobal(
          'fetch',
          vi.fn().mockResolvedValue(json({ message: 'texto libre' }, status)),
        );

        const error = await makeAdapter()
          .createPayment(request, context)
          .catch((caught: unknown) => caught);

        expect(error).toBeInstanceOf(PaymentProviderError);
        expect(error).toMatchObject({ code, retryable });
      },
    );

    it('distingue la reutilización de la llave y conserva solo un código sanitizado', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue(
          json(
            {
              code: 'IDEMPOTENCY_KEY_REUSED',
              message: 'detalle con datos: 4111 1111 1111 1111',
            },
            409,
          ),
        ),
      );

      const error = (await makeAdapter()
        .createPayment(request, context)
        .catch((caught: unknown) => caught)) as PaymentProviderError;

      expect(error).toMatchObject({
        code: 'PROVIDER_IDEMPOTENCY_CONFLICT',
        providerCode: 'IDEMPOTENCY_KEY_REUSED',
        retryable: false,
      });
      expect(error.message).not.toContain('4111');
    });

    it('ignora códigos del proveedor con formato inesperado', async () => {
      vi.stubGlobal(
        'fetch',
        vi
          .fn()
          .mockResolvedValue(json({ code: 'tarjeta 4111 rechazada' }, 400)),
      );

      const error = (await makeAdapter()
        .createPayment(request, context)
        .catch((caught: unknown) => caught)) as PaymentProviderError;

      expect(error.providerCode).toBeUndefined();
    });

    it('corta la solicitud detenida al vencer el timeout configurado', async () => {
      vi.useFakeTimers();
      vi.stubGlobal(
        'fetch',
        vi.fn(
          (_url: string, init: RequestInit) =>
            new Promise<Response>((_resolve, reject) => {
              init.signal?.addEventListener('abort', () =>
                reject(new Error('aborted')),
              );
            }),
        ),
      );

      const creating = makeAdapter(250).createPayment(request, context);
      const rejection = expect(creating).rejects.toMatchObject({
        code: 'PROVIDER_TIMEOUT',
        retryable: true,
      });

      await vi.advanceTimersByTimeAsync(250);
      await rejection;
    });

    it('traduce fallos de red y cancelación en indisponibilidad', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockRejectedValue(new Error('ECONNREFUSED')),
      );
      await expect(
        makeAdapter().createPayment(request, context),
      ).rejects.toMatchObject({ code: 'PROVIDER_UNAVAILABLE' });

      const cancelled = new AbortController();
      cancelled.abort();
      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);
      await expect(
        makeAdapter().createPayment(request, {
          ...context,
          signal: cancelled.signal,
        }),
      ).rejects.toMatchObject({ code: 'PROVIDER_UNAVAILABLE' });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('rechaza respuestas que no son JSON o no cumplen el contrato', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue(new Response('no es json', { status: 201 })),
      );
      await expect(
        makeAdapter().createPayment(request, context),
      ).rejects.toMatchObject({ code: 'PROVIDER_INVALID_RESPONSE' });

      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue(json({ paymentId: 'payment-1' }, 201)),
      );
      await expect(
        makeAdapter().createPayment(request, context),
      ).rejects.toMatchObject({ code: 'PROVIDER_INVALID_RESPONSE' });
    });
  });

  describe('consultas', () => {
    it('consulta un pago por id codificando el segmento de la ruta', async () => {
      const fetchMock = vi.fn().mockResolvedValue(json(providerPayment));
      vi.stubGlobal('fetch', fetchMock);

      await makeAdapter().getPayment('id con/espacios', {
        correlationId: 'c-1',
      });

      expect(fetchMock.mock.calls[0][0]).toBe(
        'http://payklik:3000/payments/id%20con%2Fespacios',
      );
      expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'GET' });
    });

    it('traduce un 404 al consultar por id en PROVIDER_NOT_FOUND', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue(json({ code: 'PAYMENT_NOT_FOUND' }, 404)),
      );

      await expect(
        makeAdapter().getPayment('missing', { correlationId: 'c-1' }),
      ).rejects.toMatchObject({
        code: 'PROVIDER_NOT_FOUND',
        providerCode: 'PAYMENT_NOT_FOUND',
        retryable: false,
      });
    });

    it('devuelve null si el proveedor no procesó la llave y el pago si existe', async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(json({ code: 'PAYMENT_NOT_FOUND' }, 404))
        .mockResolvedValueOnce(json(providerPayment));
      vi.stubGlobal('fetch', fetchMock);
      const adapter = makeAdapter();

      await expect(
        adapter.findPaymentByIdempotencyKey('k-1', { correlationId: 'c-1' }),
      ).resolves.toBeNull();
      await expect(
        adapter.findPaymentByIdempotencyKey('k-2', { correlationId: 'c-1' }),
      ).resolves.toMatchObject({ paymentId: 'payment-1' });
      expect(fetchMock.mock.calls[0][0]).toBe(
        'http://payklik:3000/payments/by-idempotency-key/k-1',
      );
    });
  });

  describe('refundPayment', () => {
    const refundResponse = {
      refund: {
        refundId: 'refund-1',
        reference: 'PKR-1',
        idempotencyKey: 'refund:order-1:op-1',
        amountMinor: 5000,
        currency: 'GTQ',
        createdAt: '2026-09-21T00:00:00.000Z',
      },
      paymentId: 'payment-1',
      paymentStatus: 'APPROVED',
      refundedAmountMinor: 5000,
      remainingAmountMinor: 10000,
    };
    const refundContext: PaymentProviderContext = {
      correlationId: 'correlation-1',
      idempotencyKey: 'refund:order-1:op-1',
    };

    it('envía el monto y la llave y mapea el resultado', async () => {
      const fetchMock = vi.fn().mockResolvedValue(json(refundResponse, 201));
      vi.stubGlobal('fetch', fetchMock);

      const result = await makeAdapter().refundPayment(
        'payment-1',
        { amount: { amountMinor: 5000, currency: 'GTQ' } },
        refundContext,
      );

      expect(fetchMock).toHaveBeenCalledWith(
        'http://payklik:3000/payments/payment-1/refunds',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            'idempotency-key': refundContext.idempotencyKey,
          }),
          body: JSON.stringify({
            amount: { amountMinor: 5000, currency: 'GTQ' },
          }),
        }),
      );
      expect(result).toMatchObject({
        paymentId: 'payment-1',
        refund: { amount: { amountMinor: 5000, currency: 'GTQ' } },
        remainingAmountMinor: 10000,
      });
    });

    it('sin monto reembolsa el saldo completo con un cuerpo vacío', async () => {
      const fetchMock = vi.fn().mockResolvedValue(json(refundResponse, 201));
      vi.stubGlobal('fetch', fetchMock);

      await makeAdapter().refundPayment('payment-1', {}, refundContext);

      expect(fetchMock.mock.calls[0][1]).toMatchObject({ body: '{}' });
    });

    it('rechaza un resultado que corresponde a otro pago', async () => {
      vi.stubGlobal(
        'fetch',
        vi
          .fn()
          .mockResolvedValue(
            json({ ...refundResponse, paymentId: 'otro' }, 201),
          ),
      );

      await expect(
        makeAdapter().refundPayment('payment-1', {}, refundContext),
      ).rejects.toMatchObject({ code: 'PROVIDER_INVALID_RESPONSE' });
    });
  });
});
