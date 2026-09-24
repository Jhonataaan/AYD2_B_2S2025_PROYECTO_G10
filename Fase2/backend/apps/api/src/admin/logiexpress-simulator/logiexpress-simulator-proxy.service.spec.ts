import { ServiceUnavailableException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LogiexpressSimulatorProxyService } from './logiexpress-simulator-proxy.service.js';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function createConfigService(overrides: Record<string, string> = {}) {
  const values: Record<string, string> = {
    LOGIEXPRESS_BASE_URL: 'http://logiexpress:3000',
    ...overrides,
  };
  return { get: vi.fn((key: string) => values[key]) };
}

describe('LogiexpressSimulatorProxyService', () => {
  let service: LogiexpressSimulatorProxyService;
  const configService = createConfigService();

  beforeEach(() => {
    service = new LogiexpressSimulatorProxyService(configService as any);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reporta status "error" cuando el contenedor logiexpress no responde', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new Error('connection refused')),
    );

    const health = await service.getHealth();

    expect(health.status).toBe('error');
    expect(health.service).toBe('LogiExpress');
  });

  it('reporta status "ok" cuando el contenedor responde', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (url.includes('/health/ready')) {
          return Promise.resolve(
            jsonResponse({ status: 'ready', service: 'LogiExpress', timestamp: 'now' }),
          );
        }
        if (url.includes('/__admin/scenario')) {
          return Promise.resolve(
            jsonResponse({ scenario: 'SUCCESS', delayMs: 0, affectedRequests: null }),
          );
        }
        if (url.includes('/__admin/stats')) {
          return Promise.resolve(
            jsonResponse({ totalShipments: 5, totalWebhooksSent: 3 }),
          );
        }
        return Promise.resolve(jsonResponse({}));
      }),
    );

    const health = await service.getHealth();

    expect(health.status).toBe('ok');
    expect(health.service).toBe('LogiExpress');
    expect(health.totalShipments).toBe(5);
    expect(health.totalWebhooksSent).toBe(3);
  });

  it('reenvía la configuración del escenario', async () => {
    const scenario = {
      scenario: 'TIMEOUT_AFTER_GUIDE',
      delayMs: 2000,
      affectedRequests: 1,
      failureCount: 0,
      updatedAt: 'now',
    };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(scenario)));

    const result = await service.setScenario({
      scenario: 'TIMEOUT_AFTER_GUIDE',
      delayMs: 2000,
      affectedRequests: 1,
    });

    expect(result).toEqual(scenario);
  });

  it('traduce una falla de red en ServiceUnavailableException', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNREFUSED')));

    await expect(service.getScenario()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
