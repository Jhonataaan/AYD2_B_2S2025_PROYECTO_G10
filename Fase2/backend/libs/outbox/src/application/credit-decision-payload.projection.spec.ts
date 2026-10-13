import { describe, expect, it } from 'vitest';
import { CREDIT_APPLICATION_DECIDED_EVENT_V1 } from '@sgo/contracts/credit/credit-events.contracts.js';
import { projectOutboxPayload } from './outbox-payload-projection.js';

const applicationId = '00000000-0000-4000-8000-000000000001';
const orderId = '00000000-0000-4000-8000-000000000002';
const payload = {
  eventType: CREDIT_APPLICATION_DECIDED_EVENT_V1,
  applicationId,
  orderId,
  decision: 'REJECTED',
  policyVersion: 'credit-policy-v1',
  publicReasonCodes: ['INSUFFICIENT_HISTORY'],
  correlationId: 'credit-correlation',
  occurredAt: '2026-10-12T12:00:00.000Z',
};

function project(
  value: unknown = payload,
  version = 1,
  aggregateType = 'CREDIT_APPLICATION',
  id = applicationId,
) {
  return projectOutboxPayload(
    CREDIT_APPLICATION_DECIDED_EVENT_V1,
    version,
    aggregateType,
    id,
    value,
  );
}

describe('Proyección segura de decisiones de crédito', () => {
  it.each(['APPROVED', 'REJECTED'])(
    'proyecta únicamente los cuatro campos permitidos para %s',
    (decision) => {
      expect(project({ ...payload, decision })).toEqual({
        applicationId,
        orderId,
        decision,
        occurredAt: payload.occurredAt,
      });
    },
  );

  it('no expone política, razones ni correlación del payload', () => {
    const result = project();
    expect(result).not.toHaveProperty('policyVersion');
    expect(result).not.toHaveProperty('publicReasonCodes');
    expect(result).not.toHaveProperty('correlationId');
  });

  it.each([
    null,
    [],
    'texto',
    {},
    { ...payload, email: 'privado@example.com' },
    { ...payload, score: 700 },
    { ...payload, applicationId: orderId },
    { ...payload, orderId: 'no-uuid' },
    { ...payload, decision: 'PENDING_EVALUATION' },
    { ...payload, publicReasonCodes: ['PRIVATE_SCORE'] },
    {
      ...payload,
      publicReasonCodes: ['INSUFFICIENT_HISTORY', 'INSUFFICIENT_HISTORY'],
    },
    { ...payload, occurredAt: 'ayer' },
    { ...payload, policyVersion: '' },
    { ...payload, correlationId: '' },
  ])('oculta completamente un contrato inválido: %j', (value) => {
    expect(project(value)).toBeNull();
  });

  it('mantiene ocultas versiones y agregados no registrados', () => {
    expect(project(payload, 2)).toBeNull();
    expect(project(payload, 1, 'ORDER')).toBeNull();
    expect(project(payload, 1, 'CREDIT_APPLICATION', orderId)).toBeNull();
  });
});
