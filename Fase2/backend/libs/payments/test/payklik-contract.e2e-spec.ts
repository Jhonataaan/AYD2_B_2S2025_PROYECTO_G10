import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import type {
  CreateProviderPaymentRequest,
  PaymentProviderContext,
} from '@sgo/contracts';
import { PayklikHttpAdapter } from '../src/payklik-http.adapter.js';

/**
 * Prueba de contrato del adaptador contra el simulador PayKlik real. Requiere
 * el contenedor `payklik` en ejecución: se activa con RUN_PAYKLIK_CONTRACT_E2E=true
 * (el servicio `backend-tests` de compose ya lo hace).
 */
const contractDescribe =
  process.env.RUN_PAYKLIK_CONTRACT_E2E === 'true' ? describe : describe.skip;

const BASE_URL = process.env.PAYKLIK_BASE_URL ?? 'http://payklik:3000';
const API_KEY = process.env.PAYKLIK_API_KEY ?? 'payklik-demo-key';
const CLIENT_TIMEOUT_MS = 400;

contractDescribe('PayklikHttpAdapter contra el simulador real', () => {
  const adapter = makeAdapter(API_KEY);

  const request = (orderId = randomUUID()): CreateProviderPaymentRequest => ({
    orderId,
    amount: { amountMinor: 30000, currency: 'GTQ' },
    method: 'CARD',
    paymentToken: 'tok_contract_demo',
  });
  const context = (): PaymentProviderContext => ({
    correlationId: randomUUID(),
    idempotencyKey: `contract:${randomUUID()}`,
  });

  beforeAll(async () => {
    const health = await fetch(`${BASE_URL}/health/ready`);
    expect(health.status).toBe(200);
  });

  afterEach(async () => {
    await adminReset();
  });

  afterAll(async () => {
    await adminReset();
  });

  it('crea un pago aprobado y repetir la llave devuelve el mismo pago', async () => {
    const operation = context();
    const payment = request();

    const first = await adapter.createPayment(payment, operation);
    const replay = await adapter.createPayment(payment, operation);

    expect(first).toMatchObject({
      status: 'APPROVED',
      orderId: payment.orderId,
      amount: { amountMinor: 30000, currency: 'GTQ' },
    });
    expect(replay.paymentId).toBe(first.paymentId);
    await expect(
      adapter.getPayment(first.paymentId, {
        correlationId: operation.correlationId,
      }),
    ).resolves.toMatchObject({ paymentId: first.paymentId });
  });

  it('rechaza reutilizar la llave con otro cobro y no acepta una credencial inválida', async () => {
    const operation = context();
    await adapter.createPayment(request(), operation);

    await expect(
      adapter.createPayment(request(), operation),
    ).rejects.toMatchObject({ code: 'PROVIDER_IDEMPOTENCY_CONFLICT' });
    await expect(
      makeAdapter('credencial-incorrecta').createPayment(request(), context()),
    ).rejects.toMatchObject({ code: 'PROVIDER_UNAUTHORIZED' });
  });

  it('refleja el rechazo del cobro cuando el escenario es REJECTED', async () => {
    await setScenario({ scenario: 'REJECTED' });

    const payment = await adapter.createPayment(request(), context());

    expect(payment).toMatchObject({
      status: 'REJECTED',
      authorizationCode: null,
      failureCode: 'CARD_DECLINED',
    });
  });

  it('TIMEOUT_AFTER_PROCESSING vence en el cliente pero el pago sigue consultable por llave', async () => {
    await setScenario({ scenario: 'TIMEOUT_AFTER_PROCESSING', delayMs: 1500 });
    const operation = context();

    await expect(
      adapter.createPayment(request(), operation),
    ).rejects.toMatchObject({ code: 'PROVIDER_TIMEOUT', retryable: true });

    const found = await adapter.findPaymentByIdempotencyKey(
      operation.idempotencyKey,
      { correlationId: operation.correlationId },
    );
    expect(found).toMatchObject({ status: 'APPROVED' });
  });

  it('TIMEOUT_BEFORE_PROCESSING vence en el cliente y no deja pago que conciliar', async () => {
    await setScenario({ scenario: 'TIMEOUT_BEFORE_PROCESSING', delayMs: 1500 });
    const operation = context();

    await expect(
      adapter.createPayment(request(), operation),
    ).rejects.toMatchObject({ code: 'PROVIDER_TIMEOUT' });
    await expect(
      adapter.findPaymentByIdempotencyKey(operation.idempotencyKey, {
        correlationId: operation.correlationId,
      }),
    ).resolves.toBeNull();
  });

  it('HTTP_500 y FAIL_FIRST_N se reportan como indisponibilidad y luego se recuperan con la misma llave', async () => {
    await setScenario({ scenario: 'HTTP_500' });
    await expect(
      adapter.createPayment(request(), context()),
    ).rejects.toMatchObject({ code: 'PROVIDER_UNAVAILABLE', retryable: true });

    await setScenario({ scenario: 'FAIL_FIRST_N', failFirstN: 2 });
    const operation = context();
    const payment = request();
    await expect(
      adapter.createPayment(payment, operation),
    ).rejects.toMatchObject({ code: 'PROVIDER_UNAVAILABLE' });
    await expect(
      adapter.createPayment(payment, operation),
    ).rejects.toMatchObject({ code: 'PROVIDER_UNAVAILABLE' });
    await expect(
      adapter.createPayment(payment, operation),
    ).resolves.toMatchObject({ status: 'APPROVED' });
  });

  it('reembolsa parcial y totalmente, y repetir la llave del reembolso no lo duplica', async () => {
    const payment = await adapter.createPayment(request(), context());
    const partial = context();

    const first = await adapter.refundPayment(
      payment.paymentId,
      { amount: { amountMinor: 10000, currency: 'GTQ' } },
      partial,
    );
    const replay = await adapter.refundPayment(
      payment.paymentId,
      { amount: { amountMinor: 10000, currency: 'GTQ' } },
      partial,
    );
    const rest = await adapter.refundPayment(payment.paymentId, {}, context());

    expect(replay.refund.refundId).toBe(first.refund.refundId);
    expect(first).toMatchObject({
      paymentStatus: 'APPROVED',
      remainingAmountMinor: 20000,
    });
    expect(rest).toMatchObject({
      paymentStatus: 'REFUNDED',
      remainingAmountMinor: 0,
    });
    await expect(
      adapter.refundPayment(payment.paymentId, {}, context()),
    ).rejects.toMatchObject({ code: 'PROVIDER_REJECTED_REQUEST' });
  });
});

function makeAdapter(apiKey: string): PayklikHttpAdapter {
  const values: Record<string, unknown> = {
    PAYKLIK_BASE_URL: BASE_URL,
    PAYKLIK_API_KEY: apiKey,
    PAYKLIK_REQUEST_TIMEOUT_MS: CLIENT_TIMEOUT_MS,
  };
  const config = {
    get: (key: string, fallback?: unknown) => values[key] ?? fallback,
  };
  return new PayklikHttpAdapter(config as unknown as ConfigService);
}

async function setScenario(body: Record<string, unknown>): Promise<void> {
  const response = await fetch(`${BASE_URL}/__admin/scenario`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  expect(response.status).toBe(200);
}

async function adminReset(): Promise<void> {
  await fetch(`${BASE_URL}/__admin/reset`, { method: 'POST' });
}
