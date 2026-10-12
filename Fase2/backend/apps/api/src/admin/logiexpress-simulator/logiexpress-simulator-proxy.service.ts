import {
  HttpException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { fetchSimulator } from '@sgo/platform';
import type {
  LogiExpressScenarioState,
  LogiExpressShipmentStatus,
  LogiExpressSimulatorHealth,
  LogiExpressWebhookEventDto,
  PaginatedLogiExpressShipmentsResponse,
  PaginatedLogiExpressWebhooksResponse,
  SetLogiExpressScenarioRequest,
} from '@sgo/contracts';

const DEFAULT_REQUEST_TIMEOUT_MS = 5000;

@Injectable()
export class LogiexpressSimulatorProxyService {
  private readonly baseUrl: string;
  private readonly requestTimeoutMs: number;

  constructor(configService: ConfigService) {
    this.baseUrl =
      configService.get<string>('LOGIEXPRESS_BASE_URL') ??
      'http://logiexpress:3000';
    this.requestTimeoutMs =
      Number(
        configService.get<string>('LOGIEXPRESS_SIMULATOR_REQUEST_TIMEOUT_MS'),
      ) || DEFAULT_REQUEST_TIMEOUT_MS;
  }

  async getHealth(): Promise<LogiExpressSimulatorHealth> {
    try {
      const response = await this.request<{
        status: string;
        service: string;
        timestamp: string;
      }>('GET', '/health/ready');

      const scenario = await this.getScenario().catch(() => null);
      const stats = await this.request<{
        totalShipments: number;
        totalWebhooksSent: number;
      }>('GET', '/__admin/stats').catch(() => ({
        totalShipments: 0,
        totalWebhooksSent: 0,
      }));

      return {
        status: response.status === 'ready' || response.status === 'ok' ? 'ok' : 'degraded',
        service: response.service || 'LogiExpress',
        timestamp: response.timestamp || new Date().toISOString(),
        activeScenario: scenario?.scenario ?? 'SUCCESS',
        totalShipments: stats.totalShipments ?? 0,
        totalWebhooksSent: stats.totalWebhooksSent ?? 0,
      };
    } catch {
      return {
        status: 'error',
        service: 'LogiExpress',
        timestamp: new Date().toISOString(),
        activeScenario: 'SUCCESS',
        totalShipments: 0,
        totalWebhooksSent: 0,
      };
    }
  }

  getScenario(): Promise<LogiExpressScenarioState> {
    return this.request('GET', '/__admin/scenario');
  }

  setScenario(
    input: SetLogiExpressScenarioRequest,
  ): Promise<LogiExpressScenarioState> {
    return this.request('PUT', '/__admin/scenario', input);
  }

  reset(): Promise<{ reset: true }> {
    return this.request('POST', '/__admin/reset');
  }

  listShipments(
    page = 1,
    limit = 20,
  ): Promise<PaginatedLogiExpressShipmentsResponse> {
    return this.request(
      'GET',
      `/__admin/shipments?page=${encodeURIComponent(page)}&limit=${encodeURIComponent(limit)}`,
    );
  }

  listWebhooks(
    page = 1,
    limit = 20,
  ): Promise<PaginatedLogiExpressWebhooksResponse> {
    return this.request(
      'GET',
      `/__admin/webhooks?page=${encodeURIComponent(page)}&limit=${encodeURIComponent(limit)}`,
    );
  }

  async emitWebhook(input: {
    trackingId?: string;
    status?: LogiExpressShipmentStatus;
    reason?: string;
  }): Promise<LogiExpressWebhookEventDto> {
    const webhook = await this.request<LogiExpressWebhookEventDto>(
      'POST',
      '/__admin/webhooks/emit',
      input,
    );

    // Forward the emitted webhook to SGO's internal webhook handler so that tracking and shipment status update
    try {
      const port = process.env.PORT || 3000;
      await fetch(`http://127.0.0.1:${port}/shipments/webhooks/logiexpress`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-logiexpress-signature': webhook.signature,
        },
        body: JSON.stringify(webhook),
      });
    } catch {
      // Best-effort forward in demo/simulator environment
    }

    return webhook;
  }

  async createDemoShipment(): Promise<any> {
    const randomId = Math.floor(1000 + Math.random() * 9000);
    const demoPayload = {
      orderId: `ORD-DEMO-${randomId}`,
      recipientName: `Cliente Prueba ${randomId}`,
      address: `15 Avenida 8-40, Zona ${Math.floor(1 + Math.random() * 15)}`,
      city: 'Guatemala',
      department: 'Guatemala',
      phone: `5555-${randomId}`,
      items: [
        { sku: `PROD-${randomId}`, quantity: 1, description: 'Producto de prueba en paquete' },
      ],
    };
    return this.request('POST', '/shipments', demoPayload);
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
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
    } catch {
      throw new ServiceUnavailableException(
        'El simulador LogiExpress no está disponible en este momento.',
      );
    } finally {
      clearTimeout(timeout);
    }

    const payload: unknown = await response.json().catch(() => undefined);
    if (!response.ok) {
      const message =
        payload && typeof payload === 'object' && 'message' in payload
          ? String((payload as { message: unknown }).message)
          : `El simulador LogiExpress respondió ${response.status}.`;
      throw new HttpException(message, response.status);
    }

    return payload as T;
  }
}
