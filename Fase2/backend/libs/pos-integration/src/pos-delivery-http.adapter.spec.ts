import { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PosDeliveryHttpAdapter } from './pos-delivery-http.adapter.js';

function jsonResponse(status: number, body: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

describe('PosDeliveryHttpAdapter', () => {
  const config = new ConfigService({
    POS_BASE_URL: 'http://pos:3000',
    POS_EVENT_DELIVERY_TIMEOUT_MS: '2000',
  });
  const request = {
    storeId: 'STORE-07',
    eventId: '00000000-0000-4000-8000-000000000001',
    type: 'INVENTORY_MOVEMENT',
    payload: { skuCode: 'SKU-1', movementType: 'INBOUND', quantity: 5 },
  };

  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('devuelve ACKED en una respuesta 200 (SUCCESS)', async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse(200, {
        eventId: request.eventId,
        storeId: request.storeId,
        ack: true,
        duplicate: false,
        receivedAt: '2026-01-01T00:00:00.000Z',
      }),
    );
    const adapter = new PosDeliveryHttpAdapter(config);

    const outcome = await adapter.deliverEvent(request);

    expect(outcome).toEqual({
      kind: 'ACKED',
      ack: true,
      duplicate: false,
      receivedAt: '2026-01-01T00:00:00.000Z',
    });
  });

  it('marca duplicate en DUPLICATE_ACK sin tratarlo como error', async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse(200, { ack: true, duplicate: true, receivedAt: '2026-01-01T00:00:00.000Z' }),
    );
    const adapter = new PosDeliveryHttpAdapter(config);

    const outcome = await adapter.deliverEvent(request);

    expect(outcome).toMatchObject({ kind: 'ACKED', duplicate: true });
  });

  it('mapea 503 (OFFLINE) a PROVIDER_UNAVAILABLE', async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse(503, { message: 'Tienda STORE-07 fuera de línea (simulado).' }),
    );
    const adapter = new PosDeliveryHttpAdapter(config);

    const outcome = await adapter.deliverEvent(request);

    expect(outcome.kind).toBe('PROVIDER_UNAVAILABLE');
  });

  it('mapea 500 (HTTP_500) a PROVIDER_UNAVAILABLE', async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse(500, { message: 'Fallo interno simulado.' }),
    );
    const adapter = new PosDeliveryHttpAdapter(config);

    const outcome = await adapter.deliverEvent(request);

    expect(outcome.kind).toBe('PROVIDER_UNAVAILABLE');
  });

  it('mapea 408 (TIMEOUT del simulador) a PROVIDER_TIMEOUT', async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse(408, { message: 'Tiempo de espera agotado (simulado).' }),
    );
    const adapter = new PosDeliveryHttpAdapter(config);

    const outcome = await adapter.deliverEvent(request);

    expect(outcome.kind).toBe('PROVIDER_TIMEOUT');
  });

  it('mapea un AbortError (nuestro propio timeout) a PROVIDER_TIMEOUT', async () => {
    vi.mocked(fetch).mockImplementation(() => {
      const error = new Error('aborted');
      error.name = 'AbortError';
      return Promise.reject(error);
    });
    const adapter = new PosDeliveryHttpAdapter(config);

    const outcome = await adapter.deliverEvent(request);

    expect(outcome.kind).toBe('PROVIDER_TIMEOUT');
  });

  it('mapea un error de red a PROVIDER_UNAVAILABLE', async () => {
    vi.mocked(fetch).mockRejectedValue(new Error('connection refused'));
    const adapter = new PosDeliveryHttpAdapter(config);

    const outcome = await adapter.deliverEvent(request);

    expect(outcome.kind).toBe('PROVIDER_UNAVAILABLE');
  });

  it('mapea un 400 a INVALID_REQUEST', async () => {
    vi.mocked(fetch).mockResolvedValue(
      jsonResponse(400, { message: 'eventId es requerido.' }),
    );
    const adapter = new PosDeliveryHttpAdapter(config);

    const outcome = await adapter.deliverEvent(request);

    expect(outcome.kind).toBe('INVALID_REQUEST');
  });
});
