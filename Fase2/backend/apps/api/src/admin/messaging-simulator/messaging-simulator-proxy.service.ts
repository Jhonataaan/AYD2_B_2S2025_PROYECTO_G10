import {
  HttpException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { fetchSimulator } from '@sgo/platform';
import type {
  MessagingChannel,
  MessagingScenarioState,
  MessagingSimulatorHealth,
  PaginatedMessagingMessages,
  SetMessagingScenarioRequest,
} from './messaging-simulator.contracts.js';

const DEFAULT_REQUEST_TIMEOUT_MS = 10_000;

/** Proxy protegido que conserva los detalles de conexión con Messaging fuera del navegador. */
@Injectable()
export class MessagingSimulatorProxyService {
  private readonly baseUrl: string;
  private readonly requestTimeoutMs: number;

  constructor(configService: ConfigService) {
    this.baseUrl = (
      configService.get<string>('MESSAGING_BASE_URL') ??
      'http://messaging:3000'
    ).replace(/\/$/, '');

    const configuredTimeout = Number(
      configService.get<string>('MESSAGING_REQUEST_TIMEOUT_MS'),
    );
    this.requestTimeoutMs =
      Number.isInteger(configuredTimeout) && configuredTimeout > 0
        ? configuredTimeout
        : DEFAULT_REQUEST_TIMEOUT_MS;
  }

  async getHealth(): Promise<MessagingSimulatorHealth> {
    try {
      const health = await this.request<{
        status: string;
        service: string;
        timestamp: string;
      }>('GET', '/health/ready');

      return {
        status: health.status === 'ready' ? 'ready' : 'ok',
        service: health.service,
        timestamp: health.timestamp,
      };
    } catch {
      return {
        status: 'down',
        service: 'Messaging',
        timestamp: new Date().toISOString(),
      };
    }
  }

  getScenario(channel: MessagingChannel): Promise<MessagingScenarioState> {
    return this.request(
      'GET',
      `/__admin/scenario?channel=${encodeURIComponent(channel)}`,
    );
  }

  setScenario(
    input: SetMessagingScenarioRequest,
  ): Promise<MessagingScenarioState> {
    return this.request('PUT', '/__admin/scenario', input);
  }

  resetChannel(
    channel: MessagingChannel,
  ): Promise<{ channel: MessagingChannel; reset: true }> {
    return this.request('POST', '/__admin/reset', { channel });
  }

  listMessages(
    page: number,
    limit: number,
  ): Promise<PaginatedMessagingMessages> {
    const query = new URLSearchParams({ page: String(page), limit: String(limit) });
    return this.request('GET', `/messages?${query.toString()}`);
  }

  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<T> {
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      this.requestTimeoutMs,
    );

    let response: Response;
    try {
      response = await fetchSimulator(`${this.baseUrl}${path}`, {
        method,
        headers:
          body === undefined ? undefined : { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
    } catch {
      throw new ServiceUnavailableException(
        'El simulador Messaging no está disponible en este momento.',
      );
    } finally {
      clearTimeout(timeout);
    }

    const payload: unknown = await response.json().catch(() => undefined);
    if (!response.ok) {
      const message =
        payload && typeof payload === 'object' && 'message' in payload
          ? String((payload as { message: unknown }).message)
          : `El simulador Messaging respondió ${response.status}.`;
      throw new HttpException(message, response.status);
    }

    return payload as T;
  }
}
