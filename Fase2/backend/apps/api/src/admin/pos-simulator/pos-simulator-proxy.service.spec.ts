import { ServiceUnavailableException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PosSimulatorProxyService } from './pos-simulator-proxy.service.js';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function createConfigService(overrides: Record<string, string> = {}) {
  const values: Record<string, string> = {
    POS_BASE_URL: 'http://pos:3000',
    ...overrides,
  };
  return { get: vi.fn((key: string) => values[key]) };
}

describe('PosSimulatorProxyService', () => {
  let service: PosSimulatorProxyService;
  const configService = createConfigService();

  beforeEach(() => {
    service = new PosSimulatorProxyService(configService as any);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reporta status "down" cuando el contenedor no responde', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new Error('connection refused')),
    );

    const health = await service.getHealth();

    expect(health.status).toBe('down');
  });

  it('reporta status "ready" cuando el contenedor responde', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          jsonResponse({ status: 'ready', service: 'POS', timestamp: 'now' }),
        ),
    );

    const health = await service.getHealth();

    expect(health).toMatchObject({ status: 'ready', service: 'POS' });
  });

  it('reenvía el escenario aplicado por el simulador', async () => {
    const scenario = {
      storeId: 'STORE-07',
      scenario: 'HTTP_500',
      delayMs: 0,
      affectedRequests: 3,
      updatedAt: 'now',
    };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(scenario)));

    const result = await service.setScenario({
      storeId: 'STORE-07',
      scenario: 'HTTP_500',
      affectedRequests: 3,
    });

    expect(result).toEqual(scenario);
  });

  it('traduce un error de red en ServiceUnavailableException', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNREFUSED')));

    await expect(service.getScenario('STORE-01')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('propaga el status HTTP que devuelve el simulador', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          jsonResponse({ message: 'La tienda STORE-99 no existe.' }, 404),
        ),
    );

    await expect(service.getScenario('STORE-99')).rejects.toMatchObject({
      status: 404,
    });
  });

  it('respeta POS_SIMULATOR_REQUEST_TIMEOUT_MS al abortar una solicitud colgada', async () => {
    const shortTimeoutService = new PosSimulatorProxyService(
      createConfigService({ POS_SIMULATOR_REQUEST_TIMEOUT_MS: '20' }) as any,
    );
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((_url: string, init: { signal: AbortSignal }) => {
        return new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () =>
            reject(new Error('aborted')),
          );
        });
      }),
    );

    const start = Date.now();
    await expect(
      shortTimeoutService.getScenario('STORE-01'),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);

    // Muy por debajo del default de 5000ms: prueba que se leyó la env var.
    expect(Date.now() - start).toBeLessThan(500);
  });
});
