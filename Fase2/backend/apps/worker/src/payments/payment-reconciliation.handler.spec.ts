import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  OutboxJobError,
  type OutboxHandlerRegistry,
  type OutboxJobMessage,
} from '@sgo/outbox';
import {
  ReconciliationPaymentNotFoundError,
  type PaymentReconciliationService,
} from '@sgo/payments';
import {
  PaymentReconciliationHandler,
  PaymentReconciliationHandlerRegistrar,
} from './payment-reconciliation.handler.js';

const PAYMENT_ID = '00000000-0000-4000-8000-000000000001';
const ORDER_ID = '00000000-0000-4000-8000-000000000002';

const job: OutboxJobMessage = {
  id: '00000000-0000-4000-8000-000000000003',
  jobType: 'payments.charge-reconciliation.v1',
  aggregateType: 'PAYMENT',
  aggregateId: PAYMENT_ID,
  payloadVersion: 1,
  payload: { paymentId: PAYMENT_ID, orderId: ORDER_ID },
  deduplicationKey: `payment-reconciliation:${PAYMENT_ID}`,
  correlationId: 'corr-1',
  attemptCount: 1,
  attemptsInCycle: 1,
};

describe('PaymentReconciliationHandler', () => {
  let reconcile: ReturnType<typeof vi.fn>;
  let handler: PaymentReconciliationHandler;
  const context = () => ({ signal: new AbortController().signal });

  beforeEach(() => {
    reconcile = vi
      .fn()
      .mockResolvedValue({ outcome: 'APPROVED', status: 'APPROVED' });
    handler = new PaymentReconciliationHandler({
      reconcile,
    } as unknown as PaymentReconciliationService);
  });

  it.each(['APPROVED', 'REJECTED', 'ALREADY_RESOLVED'])(
    'completa el trabajo cuando el resultado es %s',
    async (outcome) => {
      reconcile.mockResolvedValue({ outcome, status: 'APPROVED' });

      await expect(handler.handle(job, context())).resolves.toBeUndefined();
    },
  );

  it('concilia con la correlación del trabajo y el disparador WORKER', async () => {
    await handler.handle(job, context());

    expect(reconcile).toHaveBeenCalledWith(
      PAYMENT_ID,
      expect.objectContaining({ trigger: 'WORKER', correlationId: 'corr-1' }),
    );
  });

  it('usa el id del trabajo como correlación si no trae una', async () => {
    await handler.handle({ ...job, correlationId: null }, context());

    expect(reconcile).toHaveBeenCalledWith(
      PAYMENT_ID,
      expect.objectContaining({ correlationId: job.id }),
    );
  });

  it.each([
    ['PROVIDER_TIMEOUT', 'PROVIDER_TIMEOUT'],
    ['PROVIDER_UNAVAILABLE', 'PROVIDER_UNAVAILABLE'],
  ])(
    'si la pasarela sigue sin responder (%s) falla para que Outbox reintente',
    async (errorCode, expected) => {
      reconcile.mockResolvedValue({
        outcome: 'STILL_UNKNOWN',
        status: 'UNKNOWN',
        errorCode,
      });

      await expect(handler.handle(job, context())).rejects.toMatchObject({
        code: expected,
      });
    },
  );

  it('una respuesta incoherente falla con PROVIDER_INVALID_RESPONSE hasta llegar a DEAD_LETTER', async () => {
    reconcile.mockResolvedValue({
      outcome: 'NEEDS_REVIEW',
      status: 'UNKNOWN',
      errorCode: 'PROVIDER_INVALID_RESPONSE',
    });

    await expect(handler.handle(job, context())).rejects.toMatchObject({
      code: 'PROVIDER_INVALID_RESPONSE',
    });
  });

  it('un pago inexistente es un trabajo inválido', async () => {
    reconcile.mockRejectedValue(new ReconciliationPaymentNotFoundError());

    await expect(handler.handle(job, context())).rejects.toMatchObject({
      code: 'INVALID_JOB_PAYLOAD',
    });
  });

  it('un error inesperado se sanea como HANDLER_ERROR sin exponer detalles', async () => {
    reconcile.mockRejectedValue(new Error('password=secreto'));

    const error = await handler.handle(job, context()).catch((e) => e);

    expect(error).toBeInstanceOf(OutboxJobError);
    expect(error.code).toBe('HANDLER_ERROR');
    expect(error.message).not.toContain('secreto');
  });

  it('una cancelación del worker se propaga como PROVIDER_UNAVAILABLE', async () => {
    const controller = new AbortController();
    controller.abort();
    reconcile.mockRejectedValue(new Error('abortado'));

    await expect(
      handler.handle(job, { signal: controller.signal }),
    ).rejects.toMatchObject({ code: 'PROVIDER_UNAVAILABLE' });
  });

  it.each([
    ['versión de payload distinta', { payloadVersion: 2 }, 'UNSUPPORTED_PAYLOAD_VERSION'],
    ['agregado distinto', { aggregateType: 'ORDER' }, 'INVALID_JOB_PAYLOAD'],
    ['tipo distinto', { jobType: 'notifications.order-status.v1' }, 'INVALID_JOB_PAYLOAD'],
    [
      'campos extra en el payload',
      { payload: { paymentId: PAYMENT_ID, orderId: ORDER_ID, token: 'x' } },
      'INVALID_JOB_PAYLOAD',
    ],
    [
      'paymentId distinto del agregado',
      { payload: { paymentId: ORDER_ID, orderId: ORDER_ID } },
      'INVALID_JOB_PAYLOAD',
    ],
    [
      'identificador que no es UUID',
      { payload: { paymentId: PAYMENT_ID, orderId: 'no-uuid' } },
      'INVALID_JOB_PAYLOAD',
    ],
  ])('rechaza el trabajo con %s', async (_name, patch, code) => {
    await expect(
      handler.handle({ ...job, ...patch } as OutboxJobMessage, context()),
    ).rejects.toMatchObject({ code });
    expect(reconcile).not.toHaveBeenCalled();
  });

  it('el registrador publica el handler en el registro del worker', () => {
    const register = vi.fn();

    new PaymentReconciliationHandlerRegistrar(
      { register } as unknown as OutboxHandlerRegistry,
      handler,
    ).onModuleInit();

    expect(register).toHaveBeenCalledWith(handler);
  });
});
