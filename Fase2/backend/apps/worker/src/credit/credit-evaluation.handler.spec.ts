import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CreditApplicationNotFoundError,
  type CreditDecisionService,
} from '@sgo/credit';
import type { OutboxHandlerRegistry, OutboxJobMessage } from '@sgo/outbox';
import type { OutboxWorkerOptions } from '../outbox/outbox-worker.options.js';
import {
  CreditEvaluationHandler,
  CreditEvaluationHandlerRegistrar,
} from './credit-evaluation.handler.js';

const APPLICATION_ID = '3fa85f64-5717-4562-b3fc-2c963f66afa6';
const ORDER_ID = '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d';

const job: OutboxJobMessage = {
  id: '6ec0bd7f-11c0-43da-975e-2a8ad9ebae0b',
  jobType: 'credit.application.evaluation.v1',
  aggregateType: 'CREDIT_APPLICATION',
  aggregateId: APPLICATION_ID,
  payloadVersion: 1,
  payload: { applicationId: APPLICATION_ID, orderId: ORDER_ID },
  deduplicationKey: `credit-evaluation:${APPLICATION_ID}`,
  correlationId: 'corr-1',
  attemptCount: 1,
  attemptsInCycle: 1,
};

const options = { maxAttempts: 5 } as OutboxWorkerOptions;
const context = () => ({ signal: new AbortController().signal });

describe('CreditEvaluationHandler', () => {
  let evaluate: ReturnType<typeof vi.fn>;
  let handler: CreditEvaluationHandler;

  beforeEach(() => {
    evaluate = vi.fn().mockResolvedValue({ outcome: 'APPROVED' });
    handler = new CreditEvaluationHandler(
      { evaluate } as unknown as CreditDecisionService,
      options,
    );
  });

  it.each(['APPROVED', 'REJECTED', 'ALREADY_DECIDED'])(
    'completa el trabajo cuando el resultado es %s',
    async (outcome) => {
      evaluate.mockResolvedValue({ outcome });

      await expect(handler.handle(job, context())).resolves.toBeUndefined();
    },
  );

  it('evalúa con la correlación del trabajo y sin ser el último intento', async () => {
    await handler.handle(job, context());

    expect(evaluate).toHaveBeenCalledWith(APPLICATION_ID, {
      context: { correlationId: 'corr-1' },
      isFinalAttempt: false,
    });
  });

  it('marca el último intento cuando se agota el presupuesto del ciclo', async () => {
    await handler.handle({ ...job, attemptsInCycle: 5 }, context());

    expect(evaluate.mock.calls[0][1].isFinalAttempt).toBe(true);
  });

  it('un ERP no evaluable falla para que Outbox reintente con espera', async () => {
    evaluate.mockResolvedValue({ outcome: 'RETRY' });

    await expect(handler.handle(job, context())).rejects.toMatchObject({
      code: 'PROVIDER_UNAVAILABLE',
    });
  });

  it('una solicitud inexistente es un trabajo inválido', async () => {
    evaluate.mockRejectedValue(new CreditApplicationNotFoundError());

    await expect(handler.handle(job, context())).rejects.toMatchObject({
      code: 'INVALID_JOB_PAYLOAD',
    });
  });

  it('un error inesperado se sanea sin exponer detalles', async () => {
    evaluate.mockRejectedValue(new Error('password=secreto'));

    const error = await handler.handle(job, context()).catch((e) => e);

    expect(error.code).toBe('HANDLER_ERROR');
    expect(error.message).not.toContain('secreto');
  });

  it.each([
    ['versión de payload distinta', { payloadVersion: 2 }, 'UNSUPPORTED_PAYLOAD_VERSION'],
    ['agregado distinto', { aggregateType: 'ORDER' }, 'INVALID_JOB_PAYLOAD'],
    [
      'campos extra en el payload',
      { payload: { applicationId: APPLICATION_ID, orderId: ORDER_ID, x: 1 } },
      'INVALID_JOB_PAYLOAD',
    ],
    [
      'applicationId distinto del agregado',
      { payload: { applicationId: ORDER_ID, orderId: ORDER_ID } },
      'INVALID_JOB_PAYLOAD',
    ],
  ])('rechaza el trabajo con %s sin evaluar', async (_name, patch, code) => {
    await expect(
      handler.handle({ ...job, ...patch } as OutboxJobMessage, context()),
    ).rejects.toMatchObject({ code });
    expect(evaluate).not.toHaveBeenCalled();
  });

  it('el registrador publica el handler en el registro del worker', () => {
    const register = vi.fn();

    new CreditEvaluationHandlerRegistrar(
      { register } as unknown as OutboxHandlerRegistry,
      handler,
    ).onModuleInit();

    expect(register).toHaveBeenCalledWith(handler);
  });
});
