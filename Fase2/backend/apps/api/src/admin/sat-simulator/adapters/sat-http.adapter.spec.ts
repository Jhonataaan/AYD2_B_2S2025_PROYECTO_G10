import { ConfigService } from '@nestjs/config';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SatHttpAdapter } from './sat-http.adapter.js';

describe('SatHttpAdapter', () => {
    let adapter: SatHttpAdapter;
    let configService: ConfigService;

    beforeEach(() => {
        configService = {
        get: vi.fn((key: string) => {
            if (key === 'SAT_BASE_URL') return 'http://sat:3000';
            if (key === 'SAT_HTTP_TIMEOUT_MS') return '1000';
            return undefined;
        }),
        } as unknown as ConfigService;

        adapter = new SatHttpAdapter(configService);
    });

    it('certifica un documento XML correctamente', async () => {
        const mockResponse = {
        id: 'inv-123',
        status: 'CERTIFIED',
        authorizationNumber: 'AUTH-DEMO-999',
        series: 'DEMO-100',
        documentNumber: '1000001',
        hash: 'sha256-hash-sample',
        xml: '<DTE><Item>Test</Item></DTE>',
        };

        global.fetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => mockResponse,
        });

        const result = await adapter.certify({
        orderId: 'ord-1',
        customerTaxId: 'CF',
        total: { amountMinor: 10000, currency: 'GTQ' },
        xml: '<DTE><Item>Test</Item></DTE>',
        idempotencyKey: 'idem-key-1',
        });

        expect(result.status).toBe('CERTIFIED');
        expect(result.authorizationCode).toBe('AUTH-DEMO-999');
        expect(result.series).toBe('DEMO-100');
        expect(result.documentNumber).toBe('1000001');
        expect(result.hash).toBe('sha256-hash-sample');
    });

    it('maneja el rechazo de documento por esquema o regla fiscal', async () => {
        const mockErrorPayload = {
        message: 'Document rejected by SAT validation schema',
        record: {
            id: 'inv-rejected',
            status: 'REJECTED',
            hash: 'sha256-hash-err',
            validationError: 'Missing required root element (DTE / GTDocumento)',
        },
        };

        global.fetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => mockErrorPayload,
        });

        const result = await adapter.certify({
        orderId: 'ord-2',
        customerTaxId: 'CF',
        total: { amountMinor: 5000, currency: 'GTQ' },
        xml: '<BadXml></BadXml>',
        });

        expect(result.status).toBe('REJECTED');
        expect(result.reason).toContain('Missing required root element');
    });

    it('captura el timeout y devuelve estado PENDING para reintento', async () => {
        global.fetch = vi.fn().mockImplementation(() => {
        const error: any = new Error('The operation was aborted');
        error.name = 'AbortError';
        return Promise.reject(error);
        });

        const result = await adapter.certify({
        orderId: 'ord-3',
        customerTaxId: 'CF',
        total: { amountMinor: 5000, currency: 'GTQ' },
        xml: '<DTE><Item>Test</Item></DTE>',
        });

        expect(result.status).toBe('PENDING');
        expect(result.reason).toBe('Timeout waiting for SAT response');
    });
});