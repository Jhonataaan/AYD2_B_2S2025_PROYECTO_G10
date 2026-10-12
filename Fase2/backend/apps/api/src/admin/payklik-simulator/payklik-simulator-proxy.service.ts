import {
  HttpException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { fetchSimulator } from '@sgo/platform';
import type {
  PaginatedPayklikPayments,
  PayklikPaymentRecord,
  PayklikPaymentStatus,
  PayklikScenarioState,
  PayklikSimulatorHealth,
  SetPayklikScenarioRequest,
} from './payklik-simulator.contracts.js';

const REQUEST_TIMEOUT_MS = 10_000;

/** Proxy protegido: el navegador nunca conoce la URL ni la credencial de PayKlik. */
@Injectable()
export class PayklikSimulatorProxyService {
  private readonly baseUrl: string;
  private readonly apiKey: string;

  constructor(configService: ConfigService) {
    this.baseUrl = (
      configService.get<string>('PAYKLIK_BASE_URL') ?? 'http://payklik:3000'
    ).replace(/\/$/, '');
    this.apiKey =
      configService.get<string>('PAYKLIK_API_KEY') ?? 'payklik-demo-key';
  }

  async getHealth(): Promise<PayklikSimulatorHealth> {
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
        service: 'PayKlik',
        timestamp: new Date().toISOString(),
      };
    }
  }

  getScenario(): Promise<PayklikScenarioState> {
    return this.request('GET', '/__admin/scenario');
  }

  setScenario(input: SetPayklikScenarioRequest): Promise<PayklikScenarioState> {
    return this.request('PUT', '/__admin/scenario', input);
  }

  reset(): Promise<{ reset: true }> {
    return this.request('POST', '/__admin/reset');
  }

  listPayments(input: {
    page: number;
    limit: number;
    status?: PayklikPaymentStatus;
  }): Promise<PaginatedPayklikPayments> {
    const query = new URLSearchParams({
      page: String(input.page),
      limit: String(input.limit),
    });
    if (input.status) query.set('status', input.status);
    return this.request(
      'GET',
      `/payments?${query.toString()}`,
      undefined,
      true,
    );
  }

  getPayment(paymentId: string): Promise<PayklikPaymentRecord> {
    return this.request(
      'GET',
      `/payments/${encodeURIComponent(paymentId)}`,
      undefined,
      true,
    );
  }

  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
    withCredential = false,
  ): Promise<T> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    const headers: Record<string, string> = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (withCredential) headers.Authorization = `Bearer ${this.apiKey}`;

    const init: RequestInit = { method, headers, signal: controller.signal };
    if (body !== undefined) init.body = JSON.stringify(body);

    let response: Response;
    try {
      response = await fetchSimulator(`${this.baseUrl}${path}`, init);
    } catch {
      throw new ServiceUnavailableException(
        'El simulador PayKlik no está disponible en este momento.',
      );
    } finally {
      clearTimeout(timeout);
    }

    const payload: unknown = await response.json().catch(() => undefined);
    if (!response.ok) {
      const message =
        payload && typeof payload === 'object' && 'message' in payload
          ? String((payload as { message: unknown }).message)
          : `El simulador PayKlik respondió ${response.status}.`;
      throw new HttpException(message, response.status);
    }

    return payload as T;
  }
}
