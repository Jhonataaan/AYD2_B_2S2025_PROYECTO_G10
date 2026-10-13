import { HttpException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { fetchSimulator } from '@sgo/platform';
import type {
  ErpImportRecord,
  ErpScenarioState,
  ErpSimulatorHealth,
  SetErpScenarioRequest,
} from '@sgo/contracts';

const DEFAULT_REQUEST_TIMEOUT_MS = 5000;

@Injectable()
export class ErpSimulatorProxyService {
  private readonly baseUrl: string;
  private readonly requestTimeoutMs: number;

  constructor(configService: ConfigService) {
    this.baseUrl = configService.get<string>('ERP_BASE_URL') ?? 'http://erp:3000';
    this.requestTimeoutMs =
      Number(configService.get<string>('ERP_SIMULATOR_REQUEST_TIMEOUT_MS')) ||
      DEFAULT_REQUEST_TIMEOUT_MS;
  }

  async getHealth(): Promise<ErpSimulatorHealth> {
    try {
      const response = await this.request<ErpSimulatorHealth>('GET', '/health');
      return {
        status: response.status === 'ok' ? 'ok' : 'ready',
        service: response.service ?? 'ERP-Core (AS/400 Simulator)',
        system: response.system ?? 'AS/400 Legacy Sales Importer',
        timestamp: response.timestamp ?? new Date().toISOString(),
        activeScenario: response.activeScenario,
        totalImports: response.totalImports,
      };
    } catch {
      return {
        status: 'down',
        service: 'ERP-Core (AS/400 Simulator)',
        timestamp: new Date().toISOString(),
      };
    }
  }

  getScenario(): Promise<ErpScenarioState> {
    return this.request('GET', '/__admin/scenario');
  }

  setScenario(input: SetErpScenarioRequest): Promise<ErpScenarioState> {
    return this.request('PUT', '/__admin/scenario', input);
  }

  reset(): Promise<{ message: string }> {
    return this.request('POST', '/__admin/reset');
  }

  listImports(): Promise<ErpImportRecord[]> {
    return this.request('GET', '/__admin/imports');
  }

  getImport(id: string): Promise<ErpImportRecord> {
    return this.request('GET', `/imports/${encodeURIComponent(id)}`);
  }

  async getRawFile(id: string): Promise<{ content: string; contentType: string; filename: string }> {
    const record = await this.getImport(id);
    const contentType =
      record.format === 'XML' ? 'application/xml' : 'text/csv; charset=utf-8';
    const extension = record.format === 'XML' ? 'xml' : 'csv';
    return {
      content: record.rawContent,
      contentType,
      filename: `erp-export-${record.importId}.${extension}`,
    };
  }

  private async request<T>(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<T> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.requestTimeoutMs);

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
        'El simulador ERP-Core no está disponible en este momento.',
      );
    } finally {
      clearTimeout(timeout);
    }

    const payload: unknown = await response.json().catch(() => undefined);
    if (!response.ok) {
      const message =
        payload && typeof payload === 'object' && 'message' in payload
          ? String((payload as { message: unknown }).message)
          : `El simulador ERP-Core respondió ${response.status}.`;
      throw new HttpException(message, response.status);
    }

    return payload as T;
  }
}
