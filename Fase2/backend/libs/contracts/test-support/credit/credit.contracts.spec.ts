import { describe, expect, it } from 'vitest';
import {
  CREDIT_APPLICATION_DECIDED_EVENT_FIXTURE,
  CREDIT_APPLICATION_PENDING_FIXTURE,
  CREDIT_ELIGIBILITY_FIXTURES,
  CREDIT_HISTORY_NO_RECORDS_FIXTURE,
  CREDIT_HISTORY_SOURCE_UNAVAILABLE_FIXTURE,
  CREDIT_HISTORY_WITH_DATA_FIXTURE,
  FakeCreditHistoryReader,
} from './index.js';

describe('contratos compartidos de crédito v1', () => {
  it('distingue historial disponible, inexistente e indisponible', async () => {
    const availableReader = new FakeCreditHistoryReader(
      CREDIT_HISTORY_WITH_DATA_FIXTURE,
    );
    const noHistoryReader = new FakeCreditHistoryReader(
      CREDIT_HISTORY_NO_RECORDS_FIXTURE,
    );
    const unavailableReader = new FakeCreditHistoryReader(
      CREDIT_HISTORY_SOURCE_UNAVAILABLE_FIXTURE,
    );
    const context = { correlationId: 'correlation-test-001' };

    await expect(
      availableReader.getCustomerCreditHistory(
        { customerId: 'customer-fixture-001' },
        context,
      ),
    ).resolves.toMatchObject({
      purchases: { status: 'AVAILABLE' },
      payments: { status: 'AVAILABLE' },
    });
    await expect(
      noHistoryReader.getCustomerCreditHistory(
        { customerId: 'customer-fixture-no-history' },
        context,
      ),
    ).resolves.toMatchObject({ purchases: { status: 'NO_HISTORY' } });
    await expect(
      unavailableReader.getCustomerCreditHistory(
        { customerId: 'customer-fixture-source-error' },
        context,
      ),
    ).resolves.toMatchObject({
      purchases: { status: 'UNAVAILABLE', reasonCode: 'SOURCE_UNAVAILABLE' },
    });
  });

  it('no expone como equivalentes rechazo y evaluación indeterminada', () => {
    expect(CREDIT_ELIGIBILITY_FIXTURES.ineligible.status).toBe('INELIGIBLE');
    expect(CREDIT_ELIGIBILITY_FIXTURES.indeterminate.status).toBe(
      'INDETERMINATE',
    );
  });

  it('modela el plazo exigido y una transición final notificable', () => {
    expect(CREDIT_APPLICATION_PENDING_FIXTURE.repaymentPeriodDays).toBe(30);
    expect(CREDIT_APPLICATION_DECIDED_EVENT_FIXTURE.decision).toBe('REJECTED');
    expect(CREDIT_APPLICATION_DECIDED_EVENT_FIXTURE.eventType).toBe(
      'credit.application.decided.v1',
    );
  });

  it('rechaza reutilizar un fixture para una identidad de cliente distinta', async () => {
    const reader = new FakeCreditHistoryReader(
      CREDIT_HISTORY_WITH_DATA_FIXTURE,
    );

    await expect(
      reader.getCustomerCreditHistory(
        { customerId: 'customer-other' },
        { correlationId: 'correlation-test-002' },
      ),
    ).rejects.toThrow(
      'No hay fixture de historial para el cliente solicitado.',
    );
  });
});
