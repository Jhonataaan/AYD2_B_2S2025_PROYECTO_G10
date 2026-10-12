import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ErpCreditHistoryHttpAdapter } from './erp-credit-history-http.adapter.js';
import type { OperationContext } from '../../contracts/src/common/operation-context.js';

describe('ErpCreditHistoryHttpAdapter', () => {
  let adapter: ErpCreditHistoryHttpAdapter;
  const mockContext: OperationContext = {
    correlationId: 'test-correlation-id',
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    adapter = new ErpCreditHistoryHttpAdapter();
  });

  it('debe retornar los datos del cliente cuando el ERP responde 200 OK', async () => {
    const mockData = {
      customerId: 'customer-fixture-001',
      hasHistory: true,
      observedAt: '2026-10-01T12:00:00.000Z',
    };

    vi.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => mockData,
    } as Response);

    const result = await adapter.fetchCreditHistory('customer-fixture-001', mockContext);
    expect(result).toEqual(mockData);
  });

  it('debe retornar null si el ERP responde 404', async () => {
    vi.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: false,
      status: 404,
      statusText: 'Not Found',
    } as Response);

    const result = await adapter.fetchCreditHistory('unknown-cust', mockContext);
    expect(result).toBeNull();
  });

  it('debe arrojar ERP_TIMEOUT si la petición excede el tiempo límite', async () => {
    vi.spyOn(global, 'fetch').mockImplementationOnce((_url, options: any) => {
      return new Promise((_, reject) => {
        options?.signal?.addEventListener('abort', () => {
          const err = new Error('The operation was aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    });

    await expect(
      adapter.fetchCreditHistory('customer-fixture-timeout', mockContext),
    ).rejects.toThrow('ERP_TIMEOUT');
  });
});