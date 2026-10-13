import { describe, expect, it, vi } from 'vitest';
import { CREDIT_APPLICATION_DECIDED_EVENT_V1 } from '@sgo/contracts';
import type { CreditApplicationRecord, CreditStore } from '@sgo/credit';
import {
  OutboxJobError,
  type OutboxHandlerRegistry,
  type OutboxJobMessage,
} from '@sgo/outbox';
import { CreditDecisionNotificationHandler } from './credit-decision-notification.handler.js';
import { CreditNotificationHandlerRegistrar } from './credit-notification-handler.registrar.js';
import type { NotificationDeliveryService } from './notification-delivery.service.js';

const applicationId = '00000000-0000-4000-8000-000000000001';
const orderId = '00000000-0000-4000-8000-000000000002';
const customerId = '00000000-0000-4000-8000-000000000003';
const occurredAt = '2026-10-12T12:00:00.000Z';
const payload = {
  eventType: CREDIT_APPLICATION_DECIDED_EVENT_V1,
  applicationId,
  orderId,
  decision: 'APPROVED',
  policyVersion: 'credit-policy-v1',
  publicReasonCodes: [],
  correlationId: 'credit-correlation',
  occurredAt,
};

function makeJob(overrides: Partial<OutboxJobMessage> = {}): OutboxJobMessage {
  return {
    id: '00000000-0000-4000-8000-000000000004',
    jobType: CREDIT_APPLICATION_DECIDED_EVENT_V1,
    aggregateType: 'CREDIT_APPLICATION',
    aggregateId: applicationId,
    payloadVersion: 1,
    payload,
    deduplicationKey: `credit-decision:${applicationId}`,
    correlationId: payload.correlationId,
    attemptCount: 1,
    attemptsInCycle: 1,
    ...overrides,
  };
}

function setup(overrides: Partial<CreditApplicationRecord> = {}) {
  const application = {
    id: applicationId,
    orderId,
    customerId,
    status: 'APPROVED',
    policyVersion: payload.policyVersion,
    publicReasonCodes: [],
    decidedAt: new Date(occurredAt),
    ...overrides,
  };
  const findById = vi.fn().mockResolvedValue(application);
  const deliver = vi.fn().mockResolvedValue(undefined);
  const handler = new CreditDecisionNotificationHandler(
    { findById } as unknown as CreditStore,
    { deliver } as unknown as NotificationDeliveryService,
  );
  return { handler, findById, deliver };
}

const context = () => ({ signal: new AbortController().signal });

describe('CreditDecisionNotificationHandler', () => {
  it.each([
    ['APPROVED', 'CREDIT_APPROVED'],
    ['REJECTED', 'CREDIT_REJECTED'],
  ] as const)(
    'notifica la decisión %s al propietario persistido',
    async (decision, eventType) => {
      const { handler, findById, deliver } = setup({ status: decision });
      const job = makeJob({ payload: { ...payload, decision } });
      const requestContext = context();

      await handler.handle(job, requestContext);

      expect(findById).toHaveBeenCalledWith(applicationId);
      expect(deliver).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: customerId,
          orderId,
          eventType,
          template: 'credit-decision-v1',
          variables: { applicationId, decision, message: expect.any(String) },
          job,
          signal: requestContext.signal,
        }),
      );
    },
  );

  it('conserva la identidad del evento para deduplicar el replay', async () => {
    const { handler, deliver } = setup();
    const job = makeJob();
    await handler.handle(job, context());
    await handler.handle(
      { ...job, attemptCount: 2, attemptsInCycle: 2 },
      context(),
    );
    expect(deliver.mock.calls.map(([request]) => request.job.id)).toEqual([
      job.id,
      job.id,
    ]);
  });

  it.each([
    { payload: { ...payload, userId: customerId } },
    { payload: { ...payload, score: 700 } },
    { payload: { ...payload, applicationId: orderId } },
    { payload: { ...payload, decision: 'PENDING_EVALUATION' } },
    { payload: { ...payload, publicReasonCodes: ['PRIVATE_SCORE'] } },
    { payload: { ...payload, occurredAt: 'ayer' } },
    { payload: { ...payload, correlationId: 'otro-evento' } },
    { aggregateType: 'ORDER' },
    { jobType: 'otro.evento.v1' },
    { payloadVersion: 2 },
  ])(
    'rechaza contratos inválidos sin consultar ni enviar: %j',
    async (overrides) => {
      const { handler, findById, deliver } = setup();
      await expect(
        handler.handle(makeJob(overrides), context()),
      ).rejects.toBeInstanceOf(OutboxJobError);
      expect(findById).not.toHaveBeenCalled();
      expect(deliver).not.toHaveBeenCalled();
    },
  );

  it.each([
    { orderId: applicationId },
    { status: 'PENDING_EVALUATION' as const },
    { status: 'REJECTED' as const },
    { policyVersion: 'otra-politica' },
    { decidedAt: null },
    { publicReasonCodes: ['INSUFFICIENT_HISTORY' as const] },
  ])(
    'no envía un evento que difiere de la decisión guardada: %j',
    async (overrides) => {
      const { handler, deliver } = setup(overrides);
      await expect(handler.handle(makeJob(), context())).rejects.toBeInstanceOf(
        OutboxJobError,
      );
      expect(deliver).not.toHaveBeenCalled();
    },
  );

  it('rechaza una solicitud inexistente', async () => {
    const { handler, findById, deliver } = setup();
    findById.mockResolvedValue(null);
    await expect(handler.handle(makeJob(), context())).rejects.toBeInstanceOf(
      OutboxJobError,
    );
    expect(deliver).not.toHaveBeenCalled();
  });

  it('propaga la caída del canal para que Outbox reintente sin modificar crédito', async () => {
    const { handler, deliver } = setup();
    const error = new OutboxJobError('PROVIDER_UNAVAILABLE');
    deliver.mockRejectedValue(error);
    await expect(handler.handle(makeJob(), context())).rejects.toBe(error);
  });

  it('registra el consumidor en el dispatcher compartido', () => {
    const { handler } = setup();
    const register = vi.fn();
    new CreditNotificationHandlerRegistrar(
      { register } as unknown as OutboxHandlerRegistry,
      handler,
    ).onModuleInit();
    expect(register).toHaveBeenCalledWith(handler);
  });
});
