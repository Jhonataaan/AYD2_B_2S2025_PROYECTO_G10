import { ServiceUnavailableException } from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MessagingSimulatorProxyService } from './messaging-simulator-proxy.service.js';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function createConfigService(overrides: Record<string, string> = {}) {
  const values: Record<string, string> = {
    MESSAGING_BASE_URL: 'http://messaging:3000/',
    MESSAGING_REQUEST_TIMEOUT_MS: '10000',
    ...overrides,
  };
  return { get: vi.fn((key: string) => values[key]) };
}

describe('MessagingSimulatorProxyService', () => {
  let service: MessagingSimulatorProxyService;

  beforeEach(() => {
    service = new MessagingSimulatorProxyService(
      createConfigService() as any,
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('consulta la salud y normaliza el simulador listo', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse({
          status: 'ready',
          service: 'Messaging',
          timestamp: 'now',
        }),
      ),
    );

    await expect(service.getHealth()).resolves.toMatchObject({
      status: 'ready',
      service: 'Messaging',
    });
    expect(fetch).toHaveBeenCalledWith(
      'http://messaging:3000/health/ready',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('informa caída cuando Messaging no responde', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));

    await expect(service.getHealth()).resolves.toMatchObject({
      status: 'down',
      service: 'Messaging',
    });
  });

  it('consulta el escenario del canal solicitado', async () => {
    const scenario = {
      channel: 'SMS',
      scenario: 'FAIL_FIRST_N',
      remainingFailures: 2,
      delayMs: 0,
      updatedAt: 'now',
    };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(scenario)));

    await expect(service.getScenario('SMS')).resolves.toEqual(scenario);
    expect(fetch).toHaveBeenCalledWith(
      'http://messaging:3000/__admin/scenario?channel=SMS',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('aplica escenario, reinicia el canal y lista mensajes paginados', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          channel: 'EMAIL',
          scenario: 'TIMEOUT',
          remainingFailures: 0,
          delayMs: 800,
          updatedAt: 'now',
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ channel: 'EMAIL', reset: true }))
      .mockResolvedValueOnce(
        jsonResponse({ data: [], meta: { page: 2, limit: 20, total: 0, totalPages: 1 } }),
      );
    vi.stubGlobal('fetch', fetchMock);

    await service.setScenario({
      channel: 'EMAIL',
      scenario: 'TIMEOUT',
      delayMs: 800,
    });
    await service.resetChannel('EMAIL');
    await service.listMessages(2, 20);

    expect(fetchMock.mock.calls[0]).toMatchObject([
      'http://messaging:3000/__admin/scenario',
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({
          channel: 'EMAIL',
          scenario: 'TIMEOUT',
          delayMs: 800,
        }),
      }),
    ]);
    expect(fetchMock.mock.calls[1]).toMatchObject([
      'http://messaging:3000/__admin/reset',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ channel: 'EMAIL' }),
      }),
    ]);
    expect(fetchMock.mock.calls[2][0]).toBe(
      'http://messaging:3000/messages?page=2&limit=20',
    );
  });

  it('traduce fallos de red y timeout en servicio no disponible', async () => {
    const timeoutService = new MessagingSimulatorProxyService(
      createConfigService({ MESSAGING_REQUEST_TIMEOUT_MS: '20' }) as any,
    );
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(
        (_url: string, init: { signal: AbortSignal }) =>
          new Promise((_resolve, reject) => {
            init.signal.addEventListener('abort', () =>
              reject(new Error('aborted')),
            );
          }),
      ),
    );

    await expect(timeoutService.getScenario('EMAIL')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
