import { describe, expect, it, vi } from 'vitest';
import type {
  ErpCreditHistoryPort,
  ErpCustomerCreditHistoryResponse,
} from '@sgo/contracts';
import { NOW } from '../../test/credit-test-builders.js';
import type { CreditIncidentCounterPort } from './credit.tokens.js';
import { ErpCreditHistoryReader } from './erp-credit-history.reader.js';

const CUSTOMER = 'customer-1';
const CONTEXT = { correlationId: 'corr-1' };

function erpResponse(
  overrides: Partial<ErpCustomerCreditHistoryResponse> = {},
): ErpCustomerCreditHistoryResponse {
  return {
    customerId: CUSTOMER,
    hasHistory: true,
    observedAt: '2026-10-10T12:00:00.000Z',
    period: {
      from: '2026-04-11T00:00:00.000Z',
      to: '2026-10-11T00:00:00.000Z',
    },
    purchases: {
      orderCount: 4,
      totalAmount: { amountMinor: 120_000, currency: 'GTQ' },
    },
    payments: { dueCount: 4, paidOnTimeCount: 3, paidLateCount: 1, unpaidCount: 0 },
    returns: {
      returnCount: 1,
      returnedAmount: { amountMinor: 10_000, currency: 'GTQ' },
    },
    ...overrides,
  };
}

function build(
  fetchCreditHistory: ErpCreditHistoryPort['fetchCreditHistory'],
  countIncidentsSince: CreditIncidentCounterPort['countIncidentsSince'] = async () =>
    0,
) {
  return new ErpCreditHistoryReader(
    { fetchCreditHistory },
    { countIncidentsSince },
    () => NOW,
  );
}

describe('ErpCreditHistoryReader', () => {
  it('arma las cuatro secciones con datos de ERP e incidencias locales', async () => {
    const reader = build(
      async () => erpResponse(),
      async () => 2,
    );

    const snapshot = await reader.getCustomerCreditHistory(
      { customerId: CUSTOMER },
      CONTEXT,
    );

    expect(snapshot.purchases).toMatchObject({
      status: 'AVAILABLE',
      source: 'erp-core',
      data: { orderCount: 4 },
    });
    expect(snapshot.incidents).toMatchObject({
      status: 'AVAILABLE',
      data: { incidentCount: 2 },
    });
    expect(snapshot.generatedAt).toBe(NOW.toISOString());
  });

  it('un cliente que el ERP no tiene registrado queda sin historial, no como falla', async () => {
    const snapshot = await build(async () => null).getCustomerCreditHistory(
      { customerId: CUSTOMER },
      CONTEXT,
    );

    expect(snapshot.purchases.status).toBe('NO_HISTORY');
    expect(snapshot.payments.status).toBe('NO_HISTORY');
    expect(snapshot.returns.status).toBe('NO_HISTORY');
  });

  it('hasHistory en false conserva la observación del ERP', async () => {
    const snapshot = await build(async () =>
      erpResponse({ hasHistory: false }),
    ).getCustomerCreditHistory({ customerId: CUSTOMER }, CONTEXT);

    expect(snapshot.purchases).toEqual({
      status: 'NO_HISTORY',
      source: 'erp-core',
      observedAt: '2026-10-10T12:00:00.000Z',
    });
  });

  it('una sección ausente en la respuesta queda sin historial', async () => {
    const snapshot = await build(async () =>
      erpResponse({ returns: undefined }),
    ).getCustomerCreditHistory({ customerId: CUSTOMER }, CONTEXT);

    expect(snapshot.returns.status).toBe('NO_HISTORY');
    expect(snapshot.purchases.status).toBe('AVAILABLE');
  });

  it('un timeout del ERP deja las secciones como no disponibles por timeout', async () => {
    const snapshot = await build(async () => {
      throw new Error('ERP_TIMEOUT');
    }).getCustomerCreditHistory({ customerId: CUSTOMER }, CONTEXT);

    expect(snapshot.purchases).toMatchObject({
      status: 'UNAVAILABLE',
      reasonCode: 'SOURCE_TIMEOUT',
    });
  });

  it('un error HTTP del ERP deja las secciones como fuente no disponible', async () => {
    const snapshot = await build(async () => {
      throw new Error('ERP respondió con status 500');
    }).getCustomerCreditHistory({ customerId: CUSTOMER }, CONTEXT);

    expect(snapshot.payments).toMatchObject({
      status: 'UNAVAILABLE',
      reasonCode: 'SOURCE_UNAVAILABLE',
    });
  });

  it('una respuesta de otro cliente se trata como dato inválido', async () => {
    const snapshot = await build(async () =>
      erpResponse({ customerId: 'otro-cliente' }),
    ).getCustomerCreditHistory({ customerId: CUSTOMER }, CONTEXT);

    expect(snapshot.purchases).toMatchObject({
      status: 'UNAVAILABLE',
      reasonCode: 'INVALID_SOURCE_DATA',
    });
  });

  it('si fallan las incidencias, las secciones del ERP siguen disponibles', async () => {
    const snapshot = await build(
      async () => erpResponse(),
      async () => {
        throw new Error('db caída');
      },
    ).getCustomerCreditHistory({ customerId: CUSTOMER }, CONTEXT);

    expect(snapshot.incidents.status).toBe('UNAVAILABLE');
    expect(snapshot.purchases.status).toBe('AVAILABLE');
  });

  it('cuenta incidencias en la ventana de 180 días', async () => {
    const count = vi.fn(async (_customerId: string, _since: Date) => 0);
    await build(async () => erpResponse(), count).getCustomerCreditHistory(
      { customerId: CUSTOMER },
      CONTEXT,
    );

    const since = count.mock.calls[0][1];
    expect(NOW.getTime() - since.getTime()).toBe(180 * 24 * 60 * 60 * 1000);
  });
});
