import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CREDIT_POLICY_V1_DEFAULTS, CreditEligibilityService, ErpCreditHistoryReader } from '@sgo/credit';
import { ErpCreditHistoryHttpAdapter } from '@sgo/erp-credit-history';

/**
 * Elegibilidad de crédito con el adaptador HTTP real contra el simulador ERP
 * (contenedor `erp` del servicio `backend-tests`). Verifica la cadena
 * completa: ERP → lector de historial → normalización → política. Solo el
 * reloj y el contador de incidencias están controlados, para que el
 * resultado no dependa de la fecha en que corre la prueba.
 */
const erpEligibilityDescribe =
  process.env.RUN_OUTBOX_POSTGRES_E2E === 'true' ? describe : describe.skip;

// Un día después de la observación de los fixtures del simulador (1 oct).
const NOW = new Date('2026-10-11T12:00:00.000Z');

erpEligibilityDescribe('Elegibilidad de crédito contra el ERP simulado', () => {
  let service: CreditEligibilityService;
  let incidentCount = 0;

  const query = (customerId: string, amountMinor = 250_000) => ({
    customerId,
    orderId: 'order-erp-e2e',
    amount: { amountMinor, currency: 'GTQ' },
  });
  const context = { correlationId: 'erp-eligibility-e2e' };

  beforeAll(() => {
    const reader = new ErpCreditHistoryReader(
      new ErpCreditHistoryHttpAdapter(),
      { countIncidentsSince: async () => incidentCount },
      () => NOW,
    );
    service = new CreditEligibilityService(
      reader,
      CREDIT_POLICY_V1_DEFAULTS,
      () => NOW,
    );
  });

  afterAll(() => {
    incidentCount = 0;
  });

  it('un cliente con buen historial en el ERP es elegible', async () => {
    incidentCount = 0;

    const result = await service.evaluateEligibility(
      query('customer-fixture-001'),
      context,
    );

    expect(result).toMatchObject({
      status: 'ELIGIBLE',
      policyVersion: 'v1.0.0',
      publicReasonCodes: [],
    });
  });

  it('un cliente con pagos vencidos sin pagar es rechazado por política', async () => {
    const result = await service.evaluateEligibility(
      query('customer-fixture-risky'),
      context,
    );

    expect(result.status).toBe('INELIGIBLE');
    expect(result.publicReasonCodes).toEqual(['POLICY_CRITERIA_NOT_MET']);
  });

  it('un cliente que el ERP no conoce no tiene historia suficiente, no es mal pagador', async () => {
    const result = await service.evaluateEligibility(
      query('customer-without-records'),
      context,
    );

    expect(result.status).toBe('INELIGIBLE');
    expect(result.publicReasonCodes).toEqual(['INSUFFICIENT_HISTORY']);
  });

  it('un ERP con HTTP 500 es no evaluable, nunca un rechazo financiero', async () => {
    const result = await service.evaluateEligibility(
      query('customer-fixture-500'),
      context,
    );

    expect(result.status).toBe('INDETERMINATE');
    expect(result.publicReasonCodes).toEqual(['HISTORY_UNAVAILABLE']);
  });

  it('un ERP que excede el timeout es no evaluable y no bloquea la consulta', async () => {
    const started = Date.now();

    const result = await service.evaluateEligibility(
      query('customer-fixture-timeout'),
      context,
    );

    expect(result.status).toBe('INDETERMINATE');
    // El adaptador corta a los 3 s; la consulta no espera la respuesta tardía.
    expect(Date.now() - started).toBeLessThan(3_900);
  }, 15_000);

  it('las incidencias locales también cuentan en la decisión con datos reales del ERP', async () => {
    incidentCount = 5;

    const result = await service.evaluateEligibility(
      query('customer-fixture-001'),
      context,
    );

    expect(result.status).toBe('INELIGIBLE');
    incidentCount = 0;
  });

  it('un monto no soportado se rechaza aunque el historial sea bueno', async () => {
    const result = await service.evaluateEligibility(
      query('customer-fixture-001', 9_000_000),
      context,
    );

    expect(result.publicReasonCodes).toEqual(['AMOUNT_NOT_SUPPORTED']);
  });
});
