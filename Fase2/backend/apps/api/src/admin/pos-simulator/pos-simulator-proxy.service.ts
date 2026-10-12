import { HttpException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { fetchSimulator } from '@sgo/platform';
import type {
  PaginatedPosEventsResponse,
  PosScenarioState,
  PosSimulatorHealth,
  ResetPosSimulatorRequest,
  SetPosScenarioRequest,
} from '@sgo/contracts';

const DEFAULT_REQUEST_TIMEOUT_MS = 5000;

/**
 * El navegador nunca llama directo al contenedor POS: este servicio es el
 * único punto de SGO-Logic que conoce POS_BASE_URL y traduce las respuestas
 * del simulador para el panel /admin/simulators/pos.
 */
@Injectable()
export class PosSimulatorProxyService {
  private readonly baseUrl: string;
  private readonly requestTimeoutMs: number;

  constructor(configService: ConfigService) {
    this.baseUrl =
      configService.get<string>('POS_BASE_URL') ?? 'http://pos:3000';
    // Cuánto espera SGO-Logic antes de dar por caído al simulador POS.
    // Configurable vía POS_SIMULATOR_REQUEST_TIMEOUT_MS; es un concepto
    // distinto de POS_TIMEOUT_SCENARIO_DELAY_MS (cuánto tarda el propio
    // simulador en "responder" cuando su escenario activo es TIMEOUT).
    this.requestTimeoutMs =
      Number(configService.get<string>('POS_SIMULATOR_REQUEST_TIMEOUT_MS')) ||
      DEFAULT_REQUEST_TIMEOUT_MS;
  }

  async getHealth(): Promise<PosSimulatorHealth> {
    try {
      const response = await this.request<{
        status: string;
        service: string;
        timestamp: string;
      }>('GET', '/health/ready');
      return {
        status: response.status === 'ready' ? 'ready' : 'ok',
        service: response.service,
        timestamp: response.timestamp,
      };
    } catch {
      return { status: 'down', service: 'POS', timestamp: new Date().toISOString() };
    }
  }

  getScenario(storeId: string): Promise<PosScenarioState> {
    return this.request(
      'GET',
      `/__admin/scenario?storeId=${encodeURIComponent(storeId)}`,
    );
  }

  setScenario(input: SetPosScenarioRequest): Promise<PosScenarioState> {
    return this.request('PUT', '/__admin/scenario', input);
  }

  resetStore(storeId: string): Promise<{ storeId?: string; reset: true }> {
    const body: ResetPosSimulatorRequest = { storeId };
    return this.request('POST', '/__admin/reset', body);
  }

  listEvents(
    storeId: string,
    page: number,
    limit: number,
  ): Promise<PaginatedPosEventsResponse> {
    return this.request(
      'GET',
      `/stores/${encodeURIComponent(storeId)}/events?page=${page}&limit=${limit}`,
    );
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
        'El simulador POS no está disponible en este momento.',
      );
    } finally {
      clearTimeout(timeout);
    }

    const payload: unknown = await response.json().catch(() => undefined);
    if (!response.ok) {
      const message =
        payload && typeof payload === 'object' && 'message' in payload
          ? String((payload as { message: unknown }).message)
          : `El simulador POS respondió ${response.status}.`;
      throw new HttpException(message, response.status);
    }

    return payload as T;
  }
}
