import { ConflictException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CreateCreditApplicationCommandV1 } from '@sgo/contracts';
import type {
  CreditApplicationRecord,
  CreditStore,
} from '../infrastructure/credit.store.js';
import {
  CreditApplicationService,
  fingerprintApplication,
} from './credit-application.service.js';

const COMMAND: CreateCreditApplicationCommandV1 = {
  orderId: 'order-1',
  customerId: 'customer-1',
  amount: { amountMinor: 250_000, currency: 'GTQ' },
  context: { correlationId: 'corr-1', idempotencyKey: 'key-1' },
};

function record(
  overrides: Partial<CreditApplicationRecord> = {},
): CreditApplicationRecord {
  return {
    id: 'app-1',
    orderId: 'order-1',
    customerId: 'customer-1',
    amountMinor: 250_000,
    currency: 'GTQ',
    status: 'PENDING_EVALUATION',
    idempotencyKey: 'key-1',
    requestFingerprint: fingerprintApplication(COMMAND),
    correlationId: 'corr-1',
    policyVersion: null,
    publicReasonCodes: [],
    createdAt: new Date('2026-10-11T12:00:00.000Z'),
    decidedAt: null,
    dueAt: null,
    ...overrides,
  };
}

describe('CreditApplicationService', () => {
  let store: {
    findExisting: ReturnType<typeof vi.fn>;
    findById: ReturnType<typeof vi.fn>;
    findByOrderId: ReturnType<typeof vi.fn>;
    createWithEvaluationJob: ReturnType<typeof vi.fn>;
  };
  let service: CreditApplicationService;

  beforeEach(() => {
    store = {
      findExisting: vi.fn().mockResolvedValue(null),
      findById: vi.fn().mockResolvedValue(null),
      findByOrderId: vi.fn().mockResolvedValue(null),
      createWithEvaluationJob: vi
        .fn()
        .mockResolvedValue({ application: record(), created: true }),
    };
    service = new CreditApplicationService(store as unknown as CreditStore);
  });

  it('crea la solicitud pendiente con 30 días de plazo y el monto del comando', async () => {
    const result = await service.createApplication(COMMAND);

    expect(result).toMatchObject({
      applicationId: 'app-1',
      status: 'PENDING_EVALUATION',
      repaymentPeriodDays: 30,
      requestedAmount: { amountMinor: 250_000, currency: 'GTQ' },
    });
    expect(store.createWithEvaluationJob).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: 'order-1',
        customerId: 'customer-1',
        idempotencyKey: 'key-1',
        amountMinor: 250_000,
      }),
    );
  });

  it('UNIT-05 repetir la misma llave devuelve el mismo recurso sin crear otro', async () => {
    store.findExisting.mockResolvedValue(record());

    const result = await service.createApplication(COMMAND);

    expect(result.applicationId).toBe('app-1');
    expect(store.createWithEvaluationJob).not.toHaveBeenCalled();
  });

  it('UNIT-05 la misma llave con otro monto se rechaza como conflicto', async () => {
    store.findExisting.mockResolvedValue(record());

    await expect(
      service.createApplication({
        ...COMMAND,
        amount: { amountMinor: 999_999, currency: 'GTQ' },
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('la misma llave con otro cliente se rechaza como conflicto', async () => {
    store.findExisting.mockResolvedValue(record());

    await expect(
      service.createApplication({ ...COMMAND, customerId: 'customer-2' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('en una carrera, el perdedor recibe el recurso del ganador', async () => {
    store.createWithEvaluationJob.mockResolvedValue({
      application: null,
      created: false,
    });
    store.findExisting
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(record({ id: 'app-ganadora' }));

    const result = await service.createApplication(COMMAND);

    expect(result.applicationId).toBe('app-ganadora');
  });

  it('un cliente solo consulta su propia solicitud', async () => {
    store.findByOrderId.mockResolvedValue(record());

    await expect(
      service.getApplicationByOrderId('order-1', 'customer-1'),
    ).resolves.toMatchObject({ applicationId: 'app-1' });
    await expect(
      service.getApplicationByOrderId('order-1', 'otro-cliente'),
    ).resolves.toBeNull();
  });

  it('consultar por id ajeno responde igual que uno inexistente', async () => {
    store.findById.mockImplementation(async (id: string) =>
      id === 'app-1' ? record() : null,
    );

    await expect(
      service.getApplicationById('app-1', 'otro-cliente'),
    ).resolves.toBeNull();
    await expect(
      service.getApplicationById('no-existe', 'customer-1'),
    ).resolves.toBeNull();
  });

  it('una solicitud aprobada expone decisión, versión y vencimiento', async () => {
    store.findById.mockResolvedValue(
      record({
        status: 'APPROVED',
        policyVersion: 'v1.0.0',
        decidedAt: new Date('2026-10-11T12:01:00.000Z'),
        dueAt: new Date('2026-11-10T12:01:00.000Z'),
      }),
    );

    const result = await service.getApplicationById('app-1', 'customer-1');

    expect(result).toMatchObject({
      status: 'APPROVED',
      policyVersion: 'v1.0.0',
      decidedAt: '2026-10-11T12:01:00.000Z',
      dueAt: '2026-11-10T12:01:00.000Z',
    });
  });
});
