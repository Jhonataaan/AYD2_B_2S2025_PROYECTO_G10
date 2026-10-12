import { HttpException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { fetchSimulator } from '@sgo/platform';
import type {
    SatInvoiceRecord,
    SatScenarioState,
    SatSimulatorHealth,
    SetSatScenarioRequest,
} from '@sgo/contracts';

const DEFAULT_REQUEST_TIMEOUT_MS = 5000;

/**
 * Este servicio es el
 * unico punto de SGO-Logic que conoce SAT_BASE_URL y traduce las respuestas
 * del simulador para el panel /admin/simulators/sat.
 */


@Injectable()
export class SatSimulatorProxyService {
    private readonly baseUrl: string;
    private readonly requestTimeoutMs: number;

    constructor(configService: ConfigService) {
        this.baseUrl = configService.get<string>('SAT_BASE_URL') ?? 'http://sat:3000';
        this.requestTimeoutMs =
        Number(configService.get<string>('SAT_SIMULATOR_REQUEST_TIMEOUT_MS')) ||
        DEFAULT_REQUEST_TIMEOUT_MS;
    }

    async getHealth(): Promise<SatSimulatorHealth> {
        try {
        const response = await this.request<SatSimulatorHealth>('GET', '/health');
        return {
            status: response.status === 'ok' ? 'ok' : 'ready',
            service: response.service ?? 'SAT',
            timestamp: response.timestamp ?? new Date().toISOString(),
            activeScenario: response.activeScenario,
            totalInvoices: response.totalInvoices,
        };
        } catch {
        return { status: 'down', service: 'SAT', timestamp: new Date().toISOString() };
        }
    }

    getScenario(): Promise<SatScenarioState> {
        return this.request('GET', '/__admin/scenario');
    }

    setScenario(input: SetSatScenarioRequest): Promise<SatScenarioState> {
        return this.request('PUT', '/__admin/scenario', input);
    }

    reset(): Promise<{ message: string }> {
        return this.request('POST', '/__admin/reset');
    }

    listInvoices(): Promise<SatInvoiceRecord[]> {
        return this.request('GET', '/__admin/invoices');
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
            'El simulador SAT no está disponible en este momento.',
        );
        } finally {
        clearTimeout(timeout);
        }

        const payload: unknown = await response.json().catch(() => undefined);
        if (!response.ok) {
        const message =
            payload && typeof payload === 'object' && 'message' in payload
            ? String((payload as { message: unknown }).message)
            : `El simulador SAT respondió ${response.status}.`;
        throw new HttpException(message, response.status);
        }

        return payload as T;
    }
}
