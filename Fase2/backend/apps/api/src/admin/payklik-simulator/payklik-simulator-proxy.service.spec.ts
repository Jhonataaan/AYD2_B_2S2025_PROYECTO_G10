import { HttpException, ServiceUnavailableException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PayklikSimulatorProxyService } from './payklik-simulator-proxy.service.js';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function createConfigService(overrides: Record<string, string> = {}) {
  const values: Record<string, string> = {
    PAYKLIK_BASE_URL: 'http://payklik:3000/',
    PAYKLIK_API_KEY: 'demo-key-1234',
    ...overrides,
  };
  return { get: vi.fn((key: string) => values[key]) };
}

describe('PayklikSimulatorProxyService', () => {
  let service: PayklikSimulatorProxyService;

  beforeEach(() => {
    service = new PayklikSimulatorProxyService(createConfigService() as any);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('consulta la salud y normaliza el simulador listo', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          jsonResponse({
            status: 'ready',
            service: 'PayKlik',
            timestamp: 'now',
          }),
        ),
    );

    await expect(service.getHealth()).resolves.toMatchObject({
      status: 'ready',
      service: 'PayKlik',
    });
    expect(fetch).toHaveBeenCalledWith(
      'http://payklik:3000/health/ready',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('informa caída cuando PayKlik no responde', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));

    await expect(service.getHealth()).resolves.toMatchObject({
      status: 'down',
      service: 'PayKlik',
    });
  });

  it('consulta, aplica y reinicia el escenario sin enviar la credencial', async () => {
    const scenario = {
      scenario: 'FAIL_FIRST_N',
      remainingFailures: 2,
      delayMs: 0,
      requestCount: 4,
      updatedAt: 'now',
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(scenario))
      .mockResolvedValueOnce(jsonResponse(scenario))
      .mockResolvedValueOnce(jsonResponse({ reset: true }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(service.getScenario()).resolves.toEqual(scenario);
    await service.setScenario({ scenario: 'FAIL_FIRST_N', failFirstN: 2 });
    await service.reset();

    expect(fetchMock.mock.calls[0][0]).toBe(
      'http://payklik:3000/__admin/scenario',
    );
    expect(fetchMock.mock.calls[1]).toMatchObject([
      'http://payklik:3000/__admin/scenario',
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({ scenario: 'FAIL_FIRST_N', failFirstN: 2 }),
      }),
    ]);
    expect(fetchMock.mock.calls[2][0]).toBe(
      'http://payklik:3000/__admin/reset',
    );
    for (const [, init] of fetchMock.mock.calls) {
      expect(init.headers.Authorization).toBeUndefined();
    }
  });

  it('lista y detalla pagos enviando la credencial de demostración', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          data: [],
          meta: { page: 2, limit: 10, total: 0, totalPages: 1 },
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ paymentId: 'payment-1' }));
    vi.stubGlobal('fetch', fetchMock);

    await service.listPayments({ page: 2, limit: 10, status: 'REJECTED' });
    await service.getPayment('id con/espacios');

    expect(fetchMock.mock.calls[0][0]).toBe(
      'http://payklik:3000/payments?page=2&limit=10&status=REJECTED',
    );
    expect(fetchMock.mock.calls[1][0]).toBe(
      'http://payklik:3000/payments/id%20con%2Fespacios',
    );
    for (const [, init] of fetchMock.mock.calls) {
      expect(init.headers.Authorization).toBe('Bearer demo-key-1234');
    }
  });

  it('propaga el estado y el mensaje de error del simulador', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          jsonResponse({ message: 'failFirstN debe ser un entero.' }, 400),
        ),
    );

    await expect(
      service.setScenario({ scenario: 'FAIL_FIRST_N' }),
    ).rejects.toMatchObject({
      status: 400,
      message: 'failFirstN debe ser un entero.',
    });
    await expect(
      service.setScenario({ scenario: 'FAIL_FIRST_N' }),
    ).rejects.toBeInstanceOf(HttpException);
  });

  it('traduce fallos de red en servicio no disponible', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));

    await expect(service.getScenario()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
