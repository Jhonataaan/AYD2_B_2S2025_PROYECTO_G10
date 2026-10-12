import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { fetchSimulator } from '@sgo/platform';
import type {
    FiscalDocumentRequest,
    FiscalDocumentResult,
    FiscalPort,
    SatInvoiceRecord,
} from '@sgo/contracts';

const DEFAULT_TIMEOUT_MS = 6000;

@Injectable()
export class SatHttpAdapter implements FiscalPort {
    private readonly logger = new Logger(SatHttpAdapter.name);
    private readonly baseUrl: string;
    private readonly timeoutMs: number;

    constructor(configService: ConfigService) {
        this.baseUrl = configService.get<string>('SAT_BASE_URL') ?? 'http://sat:3000';
        this.timeoutMs =
        Number(configService.get<string>('SAT_HTTP_TIMEOUT_MS')) ||
        DEFAULT_TIMEOUT_MS;
    }

    async certify(request: FiscalDocumentRequest): Promise<FiscalDocumentResult> {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), this.timeoutMs);

        try {
        const headers: Record<string, string> = {
            'Content-Type': 'application/json',
        };
        if (request.idempotencyKey) {
            headers['idempotency-key'] = request.idempotencyKey;
        }

        const response = await fetchSimulator(`${this.baseUrl}/invoices`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ xml: request.xml }),
            signal: controller.signal,
        });

        const body = (await response.json().catch(() => ({}))) as any;

        if (response.ok) {
            return {
            id: body.id,
            status: body.status,
            authorizationCode: body.authorizationNumber,
            series: body.series,
            documentNumber: body.documentNumber,
            hash: body.hash,
            certifiedXml: body.xml,
            };
        }

        // Si el simulador responde con 400 
        if (response.status === 400 && body.record) {
            return {
            id: body.record.id,
            status: 'REJECTED',
            hash: body.record.hash,
            reason: body.record.validationError ?? body.message,
            };
        }

        return {
            status: 'REJECTED',
            reason: body.message ?? `SAT responded with status ${response.status}`,
        };
        } catch (error: any) {
        if (error.name === 'AbortError') {
            this.logger.warn(`Timeout requesting certification to SAT at ${this.baseUrl}`);
            return {
            status: 'PENDING',
            reason: 'Timeout waiting for SAT response',
            };
        }
        this.logger.error(`Error connecting to SAT: ${error.message}`);
        return {
            status: 'PENDING',
            reason: error.message,
        };
        } finally {
        clearTimeout(timer);
        }
    }

    async getInvoiceById(id: string): Promise<FiscalDocumentResult> {
        const response = await fetchSimulator(`${this.baseUrl}/invoices/${encodeURIComponent(id)}`);
        if (!response.ok) {
        throw new Error(`Invoice ${id} not found in SAT`);
        }
        const record = (await response.json()) as SatInvoiceRecord;
        return {
        id: record.id,
        status: record.status,
        authorizationCode: record.authorizationNumber,
        series: record.series,
        documentNumber: record.documentNumber,
        certifiedXml: record.xml,
        hash: record.hash,
        reason: record.validationError,
        };
    }

    async getInvoiceByKey(key: string): Promise<FiscalDocumentResult> {
        const response = await fetchSimulator(`${this.baseUrl}/invoices/by-key/${encodeURIComponent(key)}`);
        if (!response.ok) {
        throw new Error(`Invoice with key ${key} not found in SAT`);
        }
        const record = (await response.json()) as SatInvoiceRecord;
        return {
        id: record.id,
        status: record.status,
        authorizationCode: record.authorizationNumber,
        series: record.series,
        documentNumber: record.documentNumber,
        certifiedXml: record.xml,
        hash: record.hash,
        reason: record.validationError,
        };
    }
}
